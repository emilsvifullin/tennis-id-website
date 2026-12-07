/** Numbers, words and phone numbers as the app writes them. */

const NBSP = ' ';

/** «18 750 ₽» */
export function rubles(amount: number): string {
  return `${Math.round(amount).toLocaleString('ru-RU').replace(/\s/g, NBSP)}${NBSP}₽`;
}

/** Russian plural: plural(5, ['занятие', 'занятия', 'занятий']) → «занятий». */
export function plural(count: number, [one, few, many]: readonly [string, string, string]): string {
  const tens = Math.abs(count) % 100;
  const ones = tens % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (ones === 1) return one;
  if (ones >= 2 && ones <= 4) return few;
  return many;
}

export const LESSONS = ['занятие', 'занятия', 'занятий'] as const;
export const DAYS = ['день', 'дня', 'дней'] as const;

/** «5 занятий» */
export function count(n: number, words: readonly [string, string, string]): string {
  return `${n}${NBSP}${plural(n, words)}`;
}

/** «2 раза в неделю» */
export function timesAWeek(n: number): string {
  return `${n}${NBSP}${plural(n, ['раз', 'раза', 'раз'])} в${NBSP}неделю`;
}

// MARK: Phone numbers

export function digits(text: string): string {
  return text.replace(/\D/g, '');
}

/** Nothing typed but the «+7» the field puts in on its own: no number at all. */
export function isBlankPhone(text: string): boolean {
  return digits(text).length <= 1;
}

/** 8 925… and 925… are both +7 925…; null while the number is not whole yet. */
export function normalizePhone(text: string): string | null {
  let d = digits(text);
  const hasPlus = text.trim().startsWith('+');
  if (!hasPlus && d.startsWith('8')) d = `7${d.slice(1)}`;
  if (!hasPlus && d.startsWith('9')) d = `7${d}`;
  if (d.startsWith('7')) return d.length === 11 ? `+${d}` : null;
  return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
}

/** «+7 925 624-47-57», grouped as it is typed. */
export function formatPhone(text: string): string {
  const raw = text.trim();
  if (!raw) return '';
  let d = digits(raw);
  if (!raw.startsWith('+') && d.startsWith('8')) d = `7${d.slice(1)}`;
  if (!raw.startsWith('+') && d.startsWith('9')) d = `7${d}`;
  if (!d.startsWith('7')) return `+${d}`;
  const rest = d.slice(1, 11);
  let out = '+7';
  if (rest.length > 0) out += ` ${rest.slice(0, 3)}`;
  if (rest.length > 3) out += ` ${rest.slice(3, 6)}`;
  if (rest.length > 6) out += `-${rest.slice(6, 8)}`;
  if (rest.length > 8) out += `-${rest.slice(8, 10)}`;
  return out;
}

/** «tel:+79256244757» */
export function telLink(phone: string): string {
  return `tel:${normalizePhone(phone) ?? digits(phone)}`;
}

/** «pl***r@example.com», as the app masks the sign-in address. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return email;
  const name = email.slice(0, at);
  const domain = email.slice(at);
  if (name.length <= 3) return name[0] + '*'.repeat(name.length - 1) + domain;
  return name.slice(0, 2) + '*'.repeat(name.length - 3) + name[name.length - 1] + domain;
}

/** «1,2 МБ» */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}${NBSP}Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}${NBSP}КБ`;
  return `${(bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}${NBSP}МБ`;
}

/**
 * A random UUID (version 4). `crypto.randomUUID` exists only on a secure page (https, localhost) and from Safari 15.4,
 * Chrome 92: elsewhere it is made from `crypto.getRandomValues`, which every browser has. Without it a message could
 * not be sent at all: the chat names each message before it goes.
 */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
