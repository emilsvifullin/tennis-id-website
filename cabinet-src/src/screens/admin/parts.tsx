import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { rubles } from '../../lib/format';
import type { AttendanceStatus } from '../../lib/models';
import { addDays, dayMonth, monthShort, parts, time, daysBetween } from '../../lib/moscow';
import { href } from '../../lib/router';
import { Icon, type IconName } from '../../ui/icons';
import { Avatar, Button, Skeleton } from '../../ui/kit';
import { openMenu } from '../../ui/overlays';
import { wallUrl, type Wall } from '../../ui/shell';

/** The club's words for dates, statuses and levels, as the app's `AdminFormat`. */

const WEEKDAY_ABBR = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** «сб, 28 ноября» */
export function day(at: number): string {
  return `${WEEKDAY_ABBR[parts(at).weekday - 1]}, ${dayMonth(at)}`;
}

/** «Суббота» for a group's ISO weekday or a date. */
export function weekday(value: number, isDate = false): string {
  return WEEKDAYS[(isDate ? parts(value).weekday : value) - 1] ?? '';
}

/** «23 – 29 нояб.», or «30 нояб. – 6 дек.» across two months. */
export function weekRange(start: number): string {
  const end = addDays(start, 6);
  const a = parts(start);
  const b = parts(end);
  const first = a.month === b.month ? `${a.day}` : `${a.day} ${monthShort(start)}`;
  return `${first} – ${b.day} ${monthShort(end)}`;
}

/** When a chat last moved: the time today, «Вчера», then the date. */
export function when(at: number): string {
  const days = daysBetween(at, Date.now());
  if (days === 0) return time(at);
  if (days === 1) return 'Вчера';
  return `${parts(at).day} ${monthShort(at)}`;
}

export function statusText(status: AttendanceStatus | string | null | undefined, guest: boolean): string | null {
  switch (status) {
    case 'cancelled_with_makeup':
      return 'Отмена с отработкой';
    case 'cancelled_late':
      return 'Отмена со списанием';
    case 'makeup_booked':
      return guest ? 'Отработка' : 'Перенос на отработку';
    case 'makeup_declined':
      return 'Отказ от отработки';
    case 'replacement_accepted':
      return guest ? 'Замена' : 'Выбрана замена';
    case 'replacement_declined':
      return 'Отказ от замены';
    case 'awaiting_replacement':
      return 'Ждёт другие даты';
    case 'no_show':
      return 'Не пришёл';
    default:
      return null;
  }
}

export function paymentStatus(status: string, method: string): string {
  if (status === 'succeeded') {
    if (method === 'cash') return 'Наличными';
    if (method === 'transfer') return 'Переводом';
    if (method === 'card') return 'Картой';
    return 'По СБП';
  }
  if (status === 'canceled') return 'Отменён';
  return 'Ждёт оплаты';
}

export const LEVELS: { value: string; title: string }[] = [
  { value: 'beginner', title: 'Начинающий' },
  { value: 'amateur', title: 'Любитель' },
  { value: 'advanced', title: 'Продвинутый' },
];

export function levelTitle(level: string | null | undefined): string {
  return LEVELS.find((l) => l.value === level)?.title ?? 'Уровень не указан';
}

/** Each group's own quiet colour, picked from its id as the app picks it: the same group, the same colour. */
const PALETTE = ['#fa8c4a', '#40b89e', '#6b94fa', '#db73bf', '#f2c74d', '#8ccc66', '#9e80f2', '#66c7eb'];
export function groupColor(id: string): string {
  const hex = id.replace(/-/g, '');
  let hash = 0;
  for (let i = 0; i + 1 < hex.length; i += 2) hash = (hash * 31 + parseInt(hex.slice(i, i + 2), 16)) & 0xffff;
  return PALETTE[hash % PALETTE.length];
}

export const slotText = (weekdayNumber: number, startsAt: string) => `${weekday(weekdayNumber)}, ${startsAt.slice(0, 5)}`;

// MARK: Pieces

/**
 * A screen pushed over a tab, as the app's: a round glass «back» at the left of a bar that goes glass as the page
 * scrolls under it, the title in the middle, the screen's own buttons at the right.
 */
export function SubPage({
  title,
  back,
  actions,
  wall = 'club',
  children,
  heading,
}: {
  title: string;
  back: string;
  actions?: ComponentChildren;
  wall?: Wall | null;
  children: ComponentChildren;
  /** Shown in the bar; the document's title stays `title`. */
  heading?: string | null;
}) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    document.title = `${title} — Tennis ID`;
  }, [title]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [back, title]);
  return (
    <>
      {wall && <div class="wall wall--quiet" style={{ backgroundImage: `url(${wallUrl(wall)})` }} aria-hidden="true" />}
      <header class={`subbar${scrolled ? ' is-scrolled' : ''}`}>
        <a class="icon-btn subbar__back" href={href(back)} aria-label="Назад">
          <Icon name="chevronLeft" />
        </a>
        <h1 class="subbar__title">{heading === undefined ? title : heading}</h1>
        <div class="subbar__actions">{actions}</div>
      </header>
      <div class="subpage">{children}</div>
    </>
  );
}

/** A tab's big title with the page's own round buttons beside it. */
export function TabTitle({ title, children }: { title: string; children?: ComponentChildren }) {
  useEffect(() => {
    document.title = `${title} — Tennis ID`;
  }, [title]);
  return (
    <header class="page__head admin-head">
      <h1 class="page__title">{title}</h1>
      {children && <div class="page__actions">{children}</div>}
    </header>
  );
}

/** A section's title over its card, on the card's own edge. */
export function SectionTitle({ children, end }: { children: ComponentChildren; end?: ComponentChildren }) {
  return (
    <h2 class="admin-section">
      <span>{children}</span>
      {end && <span class="admin-section__end">{end}</span>}
    </h2>
  );
}

/** A row of the club's lists: a plain white sign, the title, a count or a clay badge, the arrow. */
export function LinkRow({ to, icon, title, value, badge }: { to: string; icon: IconName; title: string; value?: string | number | null; badge?: number }) {
  return (
    <a class="row row--link" href={href(to)}>
      <span class="row__icon">
        <Icon name={icon} />
      </span>
      <span class="row__main">
        <span class="row__title">{title}</span>
      </span>
      {badge ? (
        <span class="badge badge--clay">{badge}</span>
      ) : value !== undefined && value !== null ? (
        <span class="row__value">{value}</span>
      ) : null}
      <Icon name="chevronRight" class="row__chevron" />
    </a>
  );
}

/** A person in a list: initials, the name, a grey line under it, a mark of an unpaid bill, the arrow. */
export function PersonLine({ name, detail, owes, to, path, end }: { name: string; detail: string; owes?: boolean; to?: string; path?: string | null; end?: ComponentChildren }) {
  const body = (
    <>
      <Avatar name={name} path={path} size={40} />
      <span class="row__main">
        <span class="row__title">{name}</span>
        <span class="row__sub">{detail}</span>
      </span>
      {owes && (
        <span class="pill pill--chalk admin-bill" aria-label="Есть неоплаченный счёт">
          Счёт
        </span>
      )}
      {end}
      {to && <Icon name="chevronRight" class="row__chevron" />}
    </>
  );
  return to ? (
    <a class="row row--person" href={href(to)}>
      {body}
    </a>
  ) : (
    <div class="row row--person">{body}</div>
  );
}

export function PersonSkeleton({ index }: { index: number }) {
  return (
    <div class="row row--person row--skeleton" aria-hidden="true">
      <Skeleton width={40} height={40} radius={20} />
      <span class="row__main">
        <Skeleton width={[150, 120, 170, 135, 110, 160][index % 6]} height={15} />
        <Skeleton width={[90, 110, 70, 100, 120, 80][index % 6]} height={12} />
      </span>
    </div>
  );
}

/** A list that could not load: what went wrong and «Повторить». */
export function LoadFailed({ text, onRetry }: { text: string; onRetry: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div class="state admin-state" role="alert">
      <Icon name="offline" />
      <h2>Не удалось загрузить</h2>
      <p>{text}</p>
      <Button
        size="md"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          await onRetry();
          setBusy(false);
        }}
      >
        Повторить
      </Button>
    </div>
  );
}

/** The system's empty state: a large quiet sign, the words, an action. */
export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ComponentChildren }) {
  return (
    <div class="state admin-state admin-state--empty">
      <Icon name={icon} />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

/** «Отметить»: a bill marked paid in cash or by transfer. */
export function ConfirmPaymentButton({ onConfirm }: { onConfirm: (method: 'cash' | 'transfer') => void }) {
  return (
    <button
      type="button"
      class="btn btn--clay btn--xs"
      aria-haspopup="menu"
      onClick={(event) =>
        openMenu(event.currentTarget, [
          { label: 'Оплачено наличными', run: () => onConfirm('cash') },
          { label: 'Оплачено переводом', run: () => onConfirm('transfer') },
        ])
      }
    >
      Отметить
    </button>
  );
}

/** A bill as a bank statement has it: the name and the amount, the status and the date under it. */
export function PaymentLine({
  title,
  amount,
  status,
  date,
  method,
  reportedAt,
  onConfirm,
}: {
  title?: string;
  amount: number;
  status: string;
  date: number;
  method: string;
  reportedAt?: number | null;
  onConfirm: (method: 'cash' | 'transfer') => void;
}) {
  const pending = status === 'pending';
  const label = paymentStatus(status, method);
  let detail;
  // Wraps at the dot, never inside the sum or the date.
  const two = (a: string, b: string, strong = false) => (
    <span class={`row__sub row__note${strong ? ' admin-strong' : ''}`}>
      <span class="nowrap">{a} ·</span> <span class="nowrap">{b}</span>
    </span>
  );
  if (pending && reportedAt) detail = two(rubles(amount), `перевод ${dayMonth(reportedAt)}`, true);
  else if (pending) detail = two(rubles(amount), `с ${dayMonth(date)}`);
  else detail = <span class="row__sub">{title === undefined ? day(date) : `${label} · ${day(date)}`}</span>;
  return (
    <div class="row admin-payment">
      <span class="row__main">
        <span class="row__title">{title ?? label}</span>
        {detail}
      </span>
      {pending ? <ConfirmPaymentButton onConfirm={onConfirm} /> : <span class="admin-amount">{rubles(amount)}</span>}
    </div>
  );
}

/** How many of a group's places are taken: one segment per place. */
export function PlacesBar({ taken, capacity }: { taken: number; capacity: number }) {
  return (
    <div class="places" role="img" aria-label={`Занято мест: ${taken} из ${capacity}`}>
      {Array.from({ length: Math.max(capacity, 1) }, (_, i) => (
        <i key={i} class={i < taken ? 'is-on' : undefined} />
      ))}
    </div>
  );
}

/** A round check, as the app's `SelectionCheck`. */
export function Check({ on }: { on: boolean }) {
  return (
    <span class={`check${on ? ' is-on' : ''}`} aria-hidden="true">
      <Icon name="check" />
    </span>
  );
}

export function Stepper({ value, min, max, step = 1, onChange, label }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string }) {
  return (
    <div class="stepper__buttons" role="group" aria-label={label}>
      <button type="button" aria-label="Меньше" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <button type="button" aria-label="Больше" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}

/** The players' search, as the app's: a glass capsule with a magnifier and ⊗ to clear the words. */
export function SearchField({ value, onInput, placeholder }: { value: string; onInput: (v: string) => void; placeholder: string }) {
  return (
    <label class="search">
      <Icon name="search" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellcheck={false}
        enterkeyhint="search"
        aria-label={placeholder}
        onInput={(e) => onInput((e.currentTarget as HTMLInputElement).value)}
      />
      {value && (
        <button type="button" class="search__clear" aria-label="Очистить" onClick={() => onInput('')}>
          <Icon name="close" />
        </button>
      )}
    </label>
  );
}

/** A search that waits for a pause in typing before it asks the server. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (value === '' || value === shown) {
      setShown(value);
      return;
    }
    const timer = window.setTimeout(() => setShown(value), delay);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, delay]);
  return shown;
}
