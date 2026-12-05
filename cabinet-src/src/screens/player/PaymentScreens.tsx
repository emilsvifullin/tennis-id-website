import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ONLINE_PAYMENTS, PAYMENT_HOSTS } from '../../config';
import { count, digits, formatPhone, LESSONS, normalizePhone, rubles, timesAWeek } from '../../lib/format';
import { useTitle, useWide } from '../../lib/hooks';
import type { Payment, Quote, TransferDetails } from '../../lib/models';
import { dayMonth, monthShort, monthTitle, ms, parts } from '../../lib/moscow';
import { navigate, route } from '../../lib/router';
import {
  billTitle,
  cancelFrequencyRequest,
  frequencyRequest,
  pendingPayment,
  quote,
  reportPayment,
  requestFrequency,
  schedule,
  startPayment,
  transferDetails,
} from '../../state/cabinet';
import { playerChat } from '../../state/chat';
import { messageOf } from '../../lib/errors';
import { Icon } from '../../ui/icons';
import { Button, copyText, RollingNumber, Segmented, Skeleton, Toggle } from '../../ui/kit';
import { infoBox } from '../../ui/overlays';
import { wallUrl } from '../../ui/shell';

/**
 * Paying for the trainings, as the app's checkout (`GroupPaymentView`, `LiveCheckout`) and transfer page
 * (`TransferBillView`): the club's own price for a month, two months or the season, a bill, and the club's details
 * for a transfer by phone number with «Перевод отправлен». ЮKassa is not connected yet: when it is, a bill carries its link
 * and the payment opens there instead (`ONLINE_PAYMENTS` in config.ts).
 */

/** A bill's link to the payment page, if it leads to ЮKassa over HTTPS: a link anywhere else is never opened. */
export function paymentLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    const known = PAYMENT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    return url.protocol === 'https:' && known ? url.href : null;
  } catch {
    return null;
  }
}

/** An empty tab for the payment page, opened during the tap itself: one opened later is blocked as a popup. */
function blankTab(): Window | null {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  return tab;
}

/** The payment page: in the tab opened for it, else in a new one, else (a blocked popup) in this one. */
export function openPaymentPage(link: string, tab: Window | null = null): void {
  const target = tab && !tab.closed ? tab : blankTab();
  if (target) target.location.href = link;
  else location.assign(link);
}

interface Quotes {
  month: Quote | null;
  twoMonths: Quote | null;
  season: Quote | null;
}

const quotes = signal<Quotes | null>(null);
/** The bill just opened from the checkout, before the cabinet's reload shows it as pending. */
const openedBill = signal<{ payment: Payment; title: string } | null>(null);
/** The tab the payment pages were opened over: closing them goes back there, as a sheet would. */
let returnTo = 'schedule';
/** The most trainings a week a request may ask for. */
const MAX_A_WEEK = 7;
function opening(): void {
  const here = route.value.parts.join('/');
  if (here && !here.startsWith('pay')) returnTo = here;
}

/** Opens the checkout, or the bill already waiting; `quietly`, as the app does on its own, says nothing if empty. */
export async function openCheckout(quietly = false): Promise<void> {
  const pending = pendingPayment.value;
  const link = paymentLink(pending?.payment.confirmation_url);
  if (pending && !link) {
    if (!quietly || !pending.payment.reported_at) {
      openedBill.value = pending;
      opening();
      navigate('pay/bill');
    }
    return;
  }
  if (link) {
    if (!quietly) openPaymentPage(link);
    return;
  }
  const [month, twoMonths, season] = await Promise.all([quote('month'), quote('two_months'), quote('season')]);
  const usable = (q: Quote | null) => (q && q.months.length ? q : null);
  const found = { month: usable(month), twoMonths: usable(twoMonths), season: usable(season) };
  if (!found.month && !found.season) {
    if (!quietly) void infoBox('Tennis ID', 'Сейчас нечего оплачивать: расписание следующего месяца ещё не готово.');
    return;
  }
  quotes.value = found;
  opening();
  navigate('pay');
}

/** Writes to the club about paying: the chat opens with the bill or the pass as its topic. */
/** The membership's photo behind the payment, as on the tab it opens from: its wide cut on a wide screen. */
function PayWall() {
  const wide = useWide();
  return <div class="paypage__wall" style={{ backgroundImage: `url(${wallUrl('membership', wide)})` }} aria-hidden="true" />;
}

export function writeAboutPayment(detail: string): void {
  const chat = playerChat.value;
  if (chat) chat.draftTopic.value = { kind: 'payment', detail };
  navigate('chat/support');
}

/** «дек. 2026 г. — янв. 2027 г. · 18 750 ₽», as the app names a pass in a question about it. */
export function paymentTopic(q: Quote): string {
  const label = (start: string) => `${monthShort(ms(start))} ${parts(ms(start)).year} г.`;
  const first = q.months[0] ? label(q.months[0].start) : '';
  const last = q.months.length ? label(q.months[q.months.length - 1].start) : first;
  return `${first === last ? first : `${first} — ${last}`} · ${rubles(q.price)}`;
}

function leave(): void {
  quotes.value = null;
  openedBill.value = null;
  navigate(returnTo, { replace: true });
}

/** The season's months, as the app names them. */
function seasonLabel(q: Quote): string {
  const month = parts(ms(q.months[0]?.start ?? new Date().toISOString())).month + 1;
  if (month >= 1 && month <= 5) return 'Январь — май';
  if (month >= 6 && month <= 8) return 'Июнь — август';
  return 'Сентябрь — декабрь';
}

function quoteTitle(q: Quote): string {
  const sessions = q.months.reduce((sum, m) => sum + m.count, 0);
  switch (q.kind) {
    case 'season':
      return `${seasonLabel(q)} · ${count(sessions, LESSONS)}`;
    case 'two_months':
      return count(sessions, LESSONS);
    case 'single_visit':
      return 'Разовое занятие';
    default:
      return `${monthTitle(ms(q.months[0].start))} · ${count(sessions, LESSONS)}`;
  }
}

function explanation(q: Quote): string {
  switch (q.kind) {
    case 'two_months':
      return 'В этом месяце оплачиваются оставшиеся занятия.';
    case 'single_visit':
      return 'До конца месяца осталось одно занятие.';
    case 'remaining_month':
      return 'В расчёт входят занятия с момента оплаты.';
    case 'next_month':
      return 'Включены все занятия следующего месяца.';
    case 'season':
      return 'Каждый месяц рассчитан по своему тарифу. Скидка действует на занятия до конца сезона.';
    default:
      return 'Включены все занятия месяца.';
  }
}

// MARK: The checkout

export function CheckoutScreen() {
  useTitle('Оплата абонемента');
  const offers = quotes.value;
  useEffect(() => {
    if (!offers) navigate('membership', { replace: true });
  }, [offers]);
  if (!offers) return null;
  return <Checkout offers={offers} />;
}

function Checkout({ offers }: { offers: Quotes }) {
  const current = Math.max(1, schedule.value.frequency);
  const asked = frequencyRequest.value;
  const waiting = asked?.status === 'pending' ? asked : null;
  // An open request opens the checkout on what was asked, so its state is the first thing seen.
  const start = waiting ? waiting.to : current;
  const [plan, setPlan] = useState<'month' | 'season'>('month');
  const [chosen, setChosen] = useState<number>(Math.min(Math.max(start, 1), MAX_A_WEEK));
  // A month with two trainings or fewer left: the next one is offered with it, as the app does.
  const [withNext, setWithNext] = useState(() => !!offers.twoMonths && (offers.month?.months.reduce((s, m) => s + m.count, 0) ?? 0) <= 2);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'send' | 'cancel' | null>(null);
  const [askError, setAskError] = useState('');
  // Taps faster than a render still send one request.
  const inFlight = useRef(false);

  const season = plan === 'season' && offers.season ? offers.season : null;
  const twoMonths = plan === 'month' ? offers.twoMonths : null;
  const selected = season ?? (withNext && twoMonths ? twoMonths : offers.month);
  const requests = chosen !== current;
  const sent = !!waiting && waiting.to === chosen;

  const pay = async () => {
    if (!selected || busy) return;
    const kind = selected.kind === 'two_months' ? 'two_months' : selected.kind === 'season' ? 'season' : 'month';
    setBusy(true);
    // Opened now, while the tap still counts as the person's own: after the server's answer it would be blocked.
    const tab = ONLINE_PAYMENTS ? blankTab() : null;
    try {
      const start = await startPayment(kind);
      const title = billTitle(start.quote);
      const link = paymentLink(start.payment.confirmation_url);
      if (link) {
        openPaymentPage(link, tab);
        leave();
      } else {
        tab?.close();
        openedBill.value = { payment: start.payment, title };
        navigate('pay/bill', { replace: true });
      }
      if (start.quote.price !== selected.price) void infoBox('Tennis ID', `Расчёт обновился: к оплате ${rubles(start.quote.price)}.`);
    } catch (error) {
      tab?.close();
      void infoBox('Tennis ID', messageOf(error) || 'Не получилось создать счёт. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  const ask = async (work: 'send' | 'cancel') => {
    if (inFlight.current) return;
    inFlight.current = true;
    setAsking(work);
    setAskError('');
    try {
      if (work === 'send') await requestFrequency(chosen);
      else await cancelFrequencyRequest();
    } catch (error) {
      setAskError(messageOf(error));
    } finally {
      inFlight.current = false;
      setAsking(null);
    }
  };

  const pick = (next: () => void) => {
    next();
    setAskError('');
  };

  const upcoming = twoMonths?.months[twoMonths.months.length - 1];
  const extra = twoMonths ? twoMonths.price - (offers.month?.price ?? 0) : 0;

  let body;
  if (requests) {
    body = (
      <div class="fade" key={sent ? 'sent' : 'ask'}>
        <p class="quote__kicker">{sent ? 'Запрос отправлен' : 'Запрос клубу'}</p>
        <p class="quote__ask">{timesAWeek(chosen)}</p>
        <p class="quote__title tabular">Сейчас — {timesAWeek(current)}</p>
        <p class="quote__note">
          {sent
            ? 'Ждёт ответа клуба. Администратор подберёт группу и время, и здесь появится новая сумма.'
            : waiting
              ? `Запрос на ${timesAWeek(waiting.to)} ещё ждёт ответа: он заменится новым.`
              : 'Другую частоту подтверждает администратор: подберёт группу и время. После этого здесь появится новая сумма.'}
        </p>
      </div>
    );
  } else if (selected) {
    body = (
      <div class="fade" key={selected.kind}>
        <p class="quote__kicker">К оплате</p>
        <p class="quote__price tabular">
          <RollingNumber value={selected.price} text={rubles(selected.price)} />
        </p>
        <p class="quote__title tabular">{quoteTitle(selected)}</p>
        {selected.kind === 'season' && selected.savings > 0 && (
          <p class="quote__discount">
            <s class="tabular">{rubles(selected.subtotal)}</s>
            <span class="pill pill--solid-clay tabular">
              {selected.savings * 100 === selected.subtotal * 10 ? '−10%' : `−${rubles(selected.savings)}`}
            </span>
          </p>
        )}
        <Breakdown quote={selected} />
        <p class="quote__note">{explanation(selected)}</p>
        {waiting && <p class="quote__note">Запрос на {timesAWeek(waiting.to)} ждёт ответа клуба.</p>}
      </div>
    );
  } else {
    body = (
      <div class="fade" key="none">
        <p class="quote__title">{plan === 'season' ? 'Продажа на сезон закрыта' : 'Нет занятий для оплаты'}</p>
      </div>
    );
  }

  const actions = sent ? (
    <>
      <Button block kind="glass" onClick={leave}>
        Готово
      </Button>
      <button type="button" class="btn btn--plain btn--danger paypage__later" disabled={!!asking} aria-busy={asking === 'cancel' || undefined} onClick={() => void ask('cancel')}>
        {asking === 'cancel' ? 'Отменяем…' : 'Отменить запрос'}
      </button>
    </>
  ) : (
    <>
      {requests ? (
        <Button block busy={asking === 'send'} disabled={!!asking} onClick={() => void ask('send')}>
          {askError ? 'Повторить' : waiting ? 'Изменить запрос' : 'Отправить запрос'}
        </Button>
      ) : (
        <Button block busy={busy} disabled={!selected} onClick={() => void pay()}>
          Оплатить по СБП
        </Button>
      )}
      <button type="button" class="btn btn--plain paypage__later" onClick={leave}>
        Оплачу позже
      </button>
    </>
  );

  return (
    <div class="paypage paypage--checkout" aria-busy={busy || !!asking}>
      <PayWall />
      <header class="paypage__bar">
        <button type="button" class="icon-btn" aria-label="Закрыть" onClick={leave}>
          <Icon name="close" />
        </button>
      </header>
      <main class="paypage__main">
        {/* The period is the page's first question, so it stands by its title, not among the choices. */}
        <header class="paypage__head">
          <h1 class="paypage__title">Абонемент</h1>
          {offers.season && (
            <Segmented
              label="Период оплаты"
              value={plan}
              options={[
                { value: 'month', label: 'Месяц' },
                { value: 'season', label: 'Сезон' },
              ]}
              onChange={setPlan}
            />
          )}
        </header>
        {/* The choices: one card of rows, every row in its place whatever is chosen, so nothing opens or jumps. */}
        <section class="paypage__options" aria-label="Параметры">
          {twoMonths && upcoming && (
            <label class="option-row next-month">
              <span class="option-row__text">
                <b>Включить следующий месяц</b>
                <small class="tabular">
                  {twoMonths.savings > 0
                    ? `${monthTitle(ms(upcoming.start))} · +${rubles(extra)} · экономия ${rubles(twoMonths.savings)}`
                    : `${monthTitle(ms(upcoming.start))} · ${count(upcoming.count, LESSONS)} · +${rubles(extra)}`}
                </small>
              </span>
              <Toggle checked={withNext} onChange={setWithNext} label="Включить следующий месяц" />
            </label>
          )}
          <div class={`option-row frequency${requests ? ' is-asking' : ''}`}>
            <span class="option-row__text">
              <b>Занятий в неделю</b>
              <small key={requests ? 'ask' : 'now'} class="fade">
                {requests ? `Сейчас ${timesAWeek(current)} · подтвердит клуб` : 'Как сейчас'}
              </small>
            </span>
            <span class="frequency__stepper" role="group" aria-label="Занятий в неделю">
              <button type="button" aria-label="Меньше" disabled={chosen <= 1} onClick={() => pick(() => setChosen(chosen - 1))}>
                <Icon name="minus" />
              </button>
              <output class="frequency__value tabular" aria-live="polite">
                <RollingNumber value={chosen} text={String(chosen)} />
              </output>
              <button type="button" aria-label="Больше" disabled={chosen >= MAX_A_WEEK} onClick={() => pick(() => setChosen(chosen + 1))}>
                <Icon name="plus" />
              </button>
            </span>
          </div>
          {selected && <PayDays quote={selected} dim={requests} />}
          <button type="button" class="option-row option-row--link" onClick={() => writeAboutPayment(selected ? paymentTopic(selected) : 'Абонемент')}>
            <Icon name="chat" />
            <span class="option-row__text">
              <b>Вопрос по оплате</b>
              <small>Напишите клубу в чат</small>
            </span>
            <Icon name="chevronRight" class="option-row__go" />
          </button>
        </section>
        {asked && asked.status !== 'pending' && <FrequencyAnswer request={asked} />}
        <section class="paypage__summary" aria-label="Итог">
          <div class="quote" aria-live="polite">
            {body}
            {askError && (
              <p class="quote__error" role="alert">
                {askError}
              </p>
            )}
          </div>
          <div class="paypage__actions">{actions}</div>
        </section>
      </main>
    </div>
  );
}

const WEEKDAYS = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** What the money is for: each training of the bill by its day, or for a season each month by its count. */
function PayDays({ quote, dim }: { quote: Quote; dim: boolean }) {
  const q = { ...quote, months: quote.months.filter((m) => m.count > 0) };
  if (!q.months.length) return null;
  const long = q.months.length > 2;
  return (
    <div class={`option-row option-row--days${dim ? ' is-dim' : ''}`}>
      <span class="option-row__text">
        <b>{long ? 'Месяцы сезона' : 'Тренировки'}</b>
      </span>
      <div key={`${q.kind}-${q.months.length}`} class="paydays">
        {long
          ? q.months.map((m, i) => (
              <span key={m.start} class="paydays__month" style={{ '--i': i } as Record<string, number>}>
                <b>{monthTitle(ms(m.start))}</b>
                <small class="tabular">{count(m.count, LESSONS)}</small>
              </span>
            ))
          : q.months.map((m, mi) => (
              <div key={m.start} class="paydays__group">
                {q.months.length > 1 && <p class="paydays__label">{monthTitle(ms(m.start))}</p>}
                <div class="paydays__row">
                  {m.starts.map((at, i) => {
                    const p = parts(ms(at));
                    return (
                      <span key={at} class="payday tabular" style={{ '--i': mi * 8 + i } as Record<string, number>}>
                        {p.day}
                        <small>{WEEKDAYS[p.weekday]}</small>
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
      </div>
    </div>
  );
}

/** The club's answer to the last request: what changed, or why not, in the club's own words. */
export function FrequencyAnswer({ request }: { request: { status: string; to: number; reply: string | null; decided_at: string | null } }) {
  const done = request.status === 'done';
  return (
    <section class={`freq-answer${done ? ' is-done' : ''}`} aria-label="Ответ клуба">
      <p class="freq-answer__title">
        <Icon name={done ? 'check' : 'chat'} />
        <span>{done ? `Клуб изменил частоту: ${timesAWeek(request.to)}` : 'Клуб ответил на запрос'}</span>
      </p>
      {request.reply ? <p class="freq-answer__reply">{request.reply}</p> : !done && <p class="freq-answer__reply">Частота пока остаётся прежней.</p>}
      <p class="freq-answer__when">
        {[!done && `Вы просили ${timesAWeek(request.to)}`, request.decided_at && dayMonth(ms(request.decided_at))].filter(Boolean).join(' · ')}
      </p>
    </section>
  );
}

function Breakdown({ quote: q }: { quote: Quote }) {
  const first = q.months[0];
  if (!first) return null;
  if (q.kind === 'two_months') {
    return (
      <div class="quote__breakdown tabular">
        {q.months.map((m) => (
          <p key={m.start}>
            {monthTitle(ms(m.start))} · {m.count} × {rubles(m.session_price)}
          </p>
        ))}
      </div>
    );
  }
  if (!q.months.every((m) => m.session_price === first.session_price)) return null;
  const total = q.months.reduce((sum, m) => sum + m.count, 0);
  return (
    <div class="quote__breakdown tabular">
      <p>
        {total} × {rubles(first.session_price)}
      </p>
    </div>
  );
}

// MARK: The transfer

export function TransferScreen() {
  useTitle('Перевод по СБП');
  const bill = openedBill.value ?? pendingPayment.value;
  useEffect(() => {
    if (!bill) navigate('membership', { replace: true });
  }, [bill]);
  if (!bill) return null;
  return <Transfer payment={bill.payment} title={bill.title} />;
}

function Transfer({ payment, title }: { payment: Payment; title: string }) {
  const [details, setDetails] = useState<TransferDetails | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [reported, setReported] = useState(!!payment.reported_at);
  const [reporting, setReporting] = useState(false);
  const [copied, setCopied] = useState<'amount' | 'phone' | null>(null);
  useEffect(() => {
    let live = true;
    void transferDetails().then((d) => {
      if (!live) return;
      setDetails(d);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const complete = !!details && !!details.phone.trim() && !!details.banks.trim() && !!details.recipient.trim();
  const amount = rubles(payment.amount);

  const copy = async (what: 'amount' | 'phone') => {
    const text = what === 'amount' ? String(payment.amount) : (normalizePhone(details?.phone ?? '') ?? digits(details?.phone ?? ''));
    if (await copyText(text)) setCopied(what);
  };

  const report = async () => {
    setReporting(true);
    try {
      await reportPayment(payment.id);
      playerChat.value?.sendText(`Перевёл ${amount} по СБП — ${title.toLowerCase()}. Проверьте, пожалуйста.`, { kind: 'payment', detail: title });
      setReported(true);
    } catch (error) {
      void infoBox('Tennis ID', messageOf(error));
    } finally {
      setReporting(false);
    }
  };

  return (
    <div class="paypage">
      <PayWall />
      <header class="paypage__bar">
        <button type="button" class="icon-btn" aria-label="Закрыть" onClick={leave}>
          <Icon name="close" />
        </button>
      </header>
      {reported ? (
        <>
          <main class="paypage__main paypage__main--center fade" key="done">
            <span class="paid-mark" aria-hidden="true">
              <Icon name="check" />
            </span>
            <h1 class="paypage__title">Перевод отмечен</h1>
            <p class="lead tabular">{amount}</p>
            <p class="quote__note">Клуб проверит перевод и подтвердит оплату — абонемент появится сам.</p>
          </main>
          <footer class="paypage__foot">
            <Button block onClick={leave}>
              Готово
            </Button>
          </footer>
        </>
      ) : (
        <>
          <main class="paypage__main fade" key="bill">
            <div>
              <h1 class="paypage__title">Перевод по СБП</h1>
              <p class="paypage__sub">{title}</p>
            </div>
            <div class="transfer__amount">
              <p class="quote__price tabular">{amount}</p>
              <button type="button" class="btn btn--glass btn--sm" onClick={() => void copy('amount')}>
                <Icon name={copied === 'amount' ? 'check' : 'copy'} />
                <span>{copied === 'amount' ? 'Сумма скопирована' : 'Скопировать сумму'}</span>
              </button>
            </div>
            {!loaded ? (
              <div class="group transfer__details" aria-busy="true">
                {['Номер', 'Банк', 'Получатель'].map((label) => (
                  <div key={label} class="row">
                    <span class="row__main dim">{label}</span>
                    <Skeleton width={120} height={16} />
                  </div>
                ))}
              </div>
            ) : complete && details ? (
              <>
                <div class="group transfer__details">
                  <div class="row">
                    <span class="row__main dim">Номер</span>
                    <span class="row__value transfer__phone">{formatPhone(details.phone)}</span>
                    <button type="button" class="icon-btn icon-btn--sm icon-btn--bare" aria-label={copied === 'phone' ? 'Номер скопирован' : 'Скопировать номер'} onClick={() => void copy('phone')}>
                      <Icon name={copied === 'phone' ? 'check' : 'copy'} />
                    </button>
                  </div>
                  <div class="row">
                    <span class="row__main dim">Банк</span>
                    <span class="row__value">{details.banks}</span>
                  </div>
                  <div class="row">
                    <span class="row__main dim">Получатель</span>
                    <span class="row__value">{details.recipient}</span>
                  </div>
                </div>
                <ol class="steps">
                  <li>Скопируйте номер</li>
                  <li>В банке — перевод по номеру телефона</li>
                  <li>Скопируйте сумму и вставьте в банке</li>
                </ol>
              </>
            ) : (
              <p class="quote__note">Клуб ещё не указал, куда переводить. Оплатите в клубе — администратор отметит оплату, и абонемент появится сам.</p>
            )}
            <button type="button" class="btn btn--plain paypage__question" onClick={() => writeAboutPayment(title)}>
              <Icon name="chat" />
              <span>Вопрос по оплате</span>
            </button>
          </main>
          <footer class="paypage__foot">
            <Button block busy={reporting} disabled={!loaded || !complete} onClick={() => void report()}>
              Перевод отправлен
            </Button>
          </footer>
        </>
      )}
    </div>
  );
}
