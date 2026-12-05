/**
 * The club lives on Moscow time (UTC+3 all year, no daylight saving since 2014): every day, month and training
 * time is read there, whatever the visitor's own clock says.
 */

export const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GENITIVE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв.', 'февр.', 'март', 'апр.', 'май', 'июнь', 'июль', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];
const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export interface MoscowParts {
  year: number;
  /** 0–11 */
  month: number;
  day: number;
  /** 1 = Monday … 7 = Sunday, as the server's `isodow`. */
  weekday: number;
  hour: number;
  minute: number;
}

/** A server date: a timestamp with or without its zone, or a plain day («2026-12-01», Moscow's midnight). */
export function parse(text: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [y, m, d] = text.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d) - MSK_OFFSET_MS);
  }
  // Microseconds, as Postgres writes them, are more than every browser reads: milliseconds are enough.
  const normalized = text.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  // A timestamp without a zone was written on Moscow's clock.
  if (!/(Z|[+-]\d{2}(:?\d{2})?)$/.test(normalized)) return new Date(`${normalized}+03:00`);
  return new Date(normalized);
}

export function ms(text: string): number {
  return parse(text).getTime();
}

export function parts(date: Date | number): MoscowParts {
  const shifted = new Date((typeof date === 'number' ? date : date.getTime()) + MSK_OFFSET_MS);
  const dow = shifted.getUTCDay();
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: dow === 0 ? 7 : dow,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/** The instant of a Moscow wall-clock time. */
export function moscow(year: number, month: number, day = 1, hour = 0, minute = 0): number {
  return Date.UTC(year, month, day, hour, minute) - MSK_OFFSET_MS;
}

export function startOfDay(at: number): number {
  const p = parts(at);
  return moscow(p.year, p.month, p.day);
}

export function monthStart(at: number): number {
  const p = parts(at);
  return moscow(p.year, p.month, 1);
}

export function addMonths(at: number, count: number): number {
  const p = parts(at);
  return moscow(p.year, p.month + count, Math.min(p.day, 28), p.hour, p.minute);
}

/** The first instant of the month after the one `at` is in. */
export function monthEnd(at: number): number {
  const p = parts(at);
  return moscow(p.year, p.month + 1, 1);
}

export function addDays(at: number, count: number): number {
  return at + count * DAY_MS;
}

/** Whole calendar days from one Moscow day to another. */
export function daysBetween(from: number, to: number): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);
}

/** «2026-12-05», as the server takes a `date`. */
export function isoDay(at: number): string {
  const p = parts(at);
  return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function iso(at: number): string {
  return new Date(at).toISOString();
}

// MARK: Words

const pad = (n: number) => String(n).padStart(2, '0');

/** «18:00» */
export function time(at: number): string {
  const p = parts(at);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** «5 декабря» */
export function dayMonth(at: number): string {
  const p = parts(at);
  return `${p.day}\u00a0${MONTHS_GENITIVE[p.month]}`;
}

/** «5 декабря 2027» when not this year, else «5 декабря». */
export function dayMonthYear(at: number, now = Date.now()): string {
  const p = parts(at);
  return p.year === parts(now).year ? dayMonth(at) : `${dayMonth(at)} ${p.year}`;
}

/** «05.12» */
export function dayMonthDigits(at: number): string {
  const p = parts(at);
  return `${pad(p.day)}.${pad(p.month + 1)}`;
}

/** «5 декабря, 18:00» — a training's time as the app words it in messages and lists. */
export function trainingDate(at: number): string {
  return `${dayMonth(at)}, ${time(at)}`;
}

/** «Пн» */
export function weekdayShort(at: number): string {
  return WEEKDAYS_SHORT[parts(at).weekday - 1];
}

/** «Понедельник» */
export function weekdayLong(at: number): string {
  return WEEKDAYS[parts(at).weekday - 1];
}

export function weekdayName(isoWeekday: number, short = false): string {
  return (short ? WEEKDAYS_SHORT : WEEKDAYS)[(isoWeekday - 1 + 7) % 7];
}

/** «Декабрь» */
export function monthTitle(at: number): string {
  const name = MONTHS[parts(at).month];
  return name[0].toUpperCase() + name.slice(1);
}

/** «декабрь» */
export function monthName(at: number): string {
  return MONTHS[parts(at).month];
}

/** «дек.» */
export function monthShort(at: number): string {
  return MONTHS_SHORT[parts(at).month];
}

/** «Сегодня», «Вчера» or «5 декабря» for a chat's day header. */
export function chatDay(at: number, now = Date.now()): string {
  const days = daysBetween(at, now);
  if (days === 0) return 'Сегодня';
  if (days === 1) return 'Вчера';
  return dayMonthYear(at, now);
}

/** A list's stamp: the time today, «Вчера», the weekday this week, the date before. */
export function listStamp(at: number, now = Date.now()): string {
  const days = daysBetween(at, now);
  if (days === 0) return time(at);
  if (days === 1) return 'Вчера';
  if (days < 7) return weekdayShort(at);
  return dayMonthDigits(at);
}

/** «23 – 29 нояб.», or «30 нояб. – 6 дек.» across two months: a week from its Monday. */
export function weekRange(start: number): string {
  const end = addDays(start, 6);
  const a = parts(start);
  const b = parts(end);
  const first = a.month === b.month ? `${a.day}` : `${a.day} ${monthShort(start)}`;
  return `${first} – ${b.day} ${monthShort(end)}`;
}
