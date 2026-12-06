import { useEffect, useRef, useState } from 'preact/hooks';
import { count, LESSONS, plural, rubles, timesAWeek } from '../../lib/format';
import { messageOf } from '../../lib/errors';
import { useNow } from '../../lib/hooks';
import type { Quote } from '../../lib/models';
import { dayMonth, monthName, monthShort, monthTitle, ms, parts, time, weekdayLong } from '../../lib/moscow';
import type { PassQuote, PlayerSchedule } from '../../lib/schedule';
import { cancelFrequencyRequest, frequencyRequest, load, nextQuote, paidPasses, pendingPayment, schedule } from '../../state/cabinet';
import { Button, Row } from '../../ui/kit';
import { Page } from '../../ui/shell';
import { FrequencyAnswer, openCheckout, openPaymentPage, paymentLink, writeAboutPayment } from './PaymentScreens';
import { openTraining } from './TrainingSheet';

const DAY_MS = 86400000;

/**
 * «Абонемент», as the app's `PlayerSubscriptionView`: the pass in force as a card with what is left of it, the
 * make-ups still owed, what was paid, and the next payment: a bill waiting, or the next month to renew.
 */
export function MembershipScreen() {
  const now = useNow(60000);
  const s = schedule.value;
  const active = [...paidPasses.value].sort((a, b) => a.periodStart - b.periodStart).filter((p) => p.validUntil > now);
  const credits = s.pendingMakeups.map((t) => ({ training: t, expires: s.makeupDeadline(t.startsAt) })).filter((c) => c.expires > now);

  return (
    <Page title="Абонемент" wall="membership" class="page--membership">
      {active[0] ? <MembershipCard pass={active[0]} schedule={s} now={now} /> : (
        <div class="plate plate--pad empty-plate">
          <h2>Нет оплаченного абонемента</h2>
        </div>
      )}
      {credits.length > 0 && (
        <section class="section" aria-labelledby="credits-title">
          <h2 class="group__title split" id="credits-title">
            <span>Отработки</span>
            <span class="tabular">{credits.length}</span>
          </h2>
          <div class="group">
            {credits.map(({ training, expires }) => (
              <Row
                key={training.sourceId}
                title={`За ${dayMonth(training.startsAt)}`}
                sub={s.makeupOptions(training, now).length ? `До ${dayMonth(expires - DAY_MS)} включительно` : 'Ждём свободное место'}
                chevron
                onClick={() => openTraining(training)}
              />
            ))}
          </div>
        </section>
      )}
      {active.map((pass, index) => (
        <div key={pass.periodStart} class="pass-block">
          {index > 0 && <MembershipCard pass={pass} schedule={s} now={now} />}
          <div class="group">
            <Row title="Оплачено" value={<b class="tabular">{rubles(pass.price)}</b>} />
            <Row icon="chat" title="Вопрос по оплате" chevron onClick={() => writeAboutPayment(passTopic(pass))} />
          </div>
        </div>
      ))}
      <FrequencySection />
      <PaymentSection />
    </Page>
  );
}

function passTopic(pass: PassQuote): string {
  const label = (at: number) => `${monthShort(at)} ${parts(at).year} г.`;
  const first = label(pass.periodStart);
  const last = label(pass.months[pass.months.length - 1].start);
  return `${first === last ? first : `${first} — ${last}`} · ${rubles(pass.price)}`;
}

function passName(pass: PassQuote): string {
  switch (pass.kind) {
    case 'single_visit':
      return 'Разовое занятие';
    case 'two_months':
      return 'На два месяца';
    case 'season':
      return 'Сезонный абонемент';
    default:
      return 'Месячный абонемент';
  }
}

function period(pass: PassQuote, now: number): string {
  const start = pass.periodStart;
  const end = pass.months[pass.months.length - 1].start;
  const thisYear = parts(now).year;
  const startYear = parts(start).year;
  const endYear = parts(end).year;
  if (start === end) return startYear === thisYear ? monthTitle(start) : `${monthTitle(start)} ${startYear}`;
  const first = startYear === endYear ? monthTitle(start) : `${monthTitle(start)} ${startYear}`;
  return `${first} — ${monthName(end)} ${endYear}`;
}

function MembershipCard({ pass, schedule: s, now }: { pass: PassQuote; schedule: PlayerSchedule; now: number }) {
  const remaining = s.remainingSessions(pass, now);
  const replace = s.awaitingClubReplacements(pass);
  const makeup = s.awaitingMakeups(pass, now);
  const awaiting = Math.min(replace + makeup, remaining);
  const used = now >= pass.periodStart && remaining === 0;
  const state = now < pass.periodStart ? 'Оплачен' : used ? 'Использован' : 'Активен';
  const verb = (n: number) => (n === 1 ? 'ждёт' : 'ждут');
  const awaitingLine =
    replace && makeup
      ? `Из них ждут замены — ${replace}, отработки — ${makeup}`
      : replace
        ? `Из них ${replace} ${verb(replace)} замены`
        : makeup
          ? `Из них ${makeup} ${verb(makeup)} отработки`
          : null;
  const details =
    pass.kind === 'single_visit' && pass.sessions[0] !== undefined
      ? `${weekdayLong(pass.sessions[0])}, ${time(pass.sessions[0])}`
      : `${timesAWeek(pass.frequency)} · до ${dayMonth(pass.validUntil - DAY_MS)}`;
  const ahead = remaining - awaiting;
  return (
    <section class="plate membership" aria-label="Абонемент">
      <div class="membership__head">
        <h2>{pass.kind === 'single_visit' ? passName(pass) : period(pass, now)}</h2>
        <span class={`pill ${used ? '' : 'pill--chalk'}`}>{state}</span>
      </div>
      <p class="membership__details">{details}</p>
      <p class="membership__label">Осталось</p>
      <p class="membership__left">
        <b class="tabular">{remaining}</b>
        <span>
          из {pass.count} {plural(pass.count, ['занятия', 'занятий', 'занятий'])}
        </span>
      </p>
      {pass.count > 0 && pass.count <= 16 ? (
        <div class="bar bar--segments" aria-hidden="true">
          {Array.from({ length: pass.count }, (_, i) => (
            <i key={i} class={i < ahead ? 'is-on' : i < remaining ? 'is-awaiting' : undefined} />
          ))}
        </div>
      ) : (
        <div class="bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${pass.count ? remaining / pass.count : 0})` }} />
        </div>
      )}
      {awaitingLine && <p class="membership__details membership__awaiting">{awaitingLine}</p>}
    </section>
  );
}

/** The player's request to train more or less often: waiting for the club, or the club's answer. */
function FrequencySection() {
  const request = frequencyRequest.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  if (!request) return null;
  if (request.status !== 'pending') {
    return (
      <div class="membership-gap">
        <FrequencyAnswer request={request} />
      </div>
    );
  }
  const cancel = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await cancelFrequencyRequest();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <section class="plate plate--pad freq-card" aria-live="polite">
      <h2>Запрос отправлен · ждёт ответа клуба</h2>
      <p class="freq-card__to">{timesAWeek(request.to)}</p>
      <p class="dim">
        {request.from > 0 && `Сейчас — ${timesAWeek(request.from)}. `}Администратор подберёт группу и время, и здесь появится ответ.
      </p>
      {error && (
        <p class="quote__error" role="alert">
          {error}
        </p>
      )}
      <Button kind="glass" block busy={busy} onClick={() => void cancel()}>
        {error ? 'Повторить отмену' : 'Отменить запрос'}
      </Button>
    </section>
  );
}

/** The next payment: a bill waiting (checked every few seconds until the club confirms it), or the renewal. */
function PaymentSection() {
  const pending = pendingPayment.value;
  const pendingId = pending?.payment.id;
  useEffect(() => {
    if (!pendingId) return;
    // Only while the page is seen: a tab in the background does not ask the server every 8 s (coming back reloads).
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void load(true), 8000);
    return () => window.clearInterval(timer);
  }, [pendingId]);

  if (pending) {
    const reported = !!pending.payment.reported_at;
    const link = paymentLink(pending.payment.confirmation_url);
    return (
      <section class="plate plate--pad pay-card" aria-live="polite">
        <h2>{reported ? 'Ждём подтверждения клуба' : 'Счёт ждёт оплаты'}</h2>
        <p class="pay-card__amount tabular">{rubles(pending.payment.amount)}</p>
        {link ? (
          <Button block onClick={() => openPaymentPage(link)}>
            Оплатить по СБП
          </Button>
        ) : !reported ? (
          <Button block onClick={() => void openCheckout()}>
            Оплатить по СБП
          </Button>
        ) : (
          <p class="dim">Вы отметили перевод. Абонемент появится здесь, как только клуб его увидит.</p>
        )}
      </section>
    );
  }
  const q = nextQuote.value;
  if (!q || !q.months.length) return null;
  return <RenewalCard quote={q} />;
}

function renewalPeriod(q: Quote): string {
  if (q.kind === 'season') return 'Сезон';
  const first = ms(q.months[0].start);
  if (q.months.length > 1) return `${monthTitle(first)} — ${monthName(ms(q.months[q.months.length - 1].start))}`;
  return monthTitle(first);
}

function RenewalCard({ quote: q }: { quote: Quote }) {
  const sessions = q.months.reduce((sum, m) => sum + m.count, 0);
  return (
    <section class="plate plate--pad renewal">
      <div class="renewal__line dim">
        <span>{q.kind === 'next_month' ? 'Дальше' : 'К оплате'}</span>
        <span class="tabular">{count(sessions, LESSONS)}</span>
      </div>
      <div class="renewal__line renewal__title">
        <span>{renewalPeriod(q)}</span>
        <span class="tabular">{rubles(q.price)}</span>
      </div>
      <Button block onClick={() => void openCheckout()}>
        Продлить
      </Button>
    </section>
  );
}
