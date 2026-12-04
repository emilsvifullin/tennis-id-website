import type { Court, Quote, Schedule, ScheduleSession, SessionRef } from './models';
import { addMonths, monthEnd, monthStart, ms } from './moscow';

/**
 * The player's schedule as the app reads it (`PlayerSchedule.swift`, `Training.swift`): what happened to each
 * training, the make-ups and replacements booked on other days, what is paid and how long a make-up keeps.
 * The server decides every change; this only reads its answer the way the screens show it.
 */

export type Status =
  | { kind: 'withMakeup' }
  | { kind: 'makeupBooked'; date: number }
  | { kind: 'makeupDeclined' }
  | { kind: 'late' }
  | { kind: 'clubReplacement'; dates: number[] }
  | { kind: 'clubReplacementAccepted'; date: number }
  | { kind: 'clubReplacementDeclined' }
  | { kind: 'clubAwaiting' };

export const CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

export function statusTitle(status: Status): string {
  switch (status.kind) {
    case 'withMakeup':
    case 'makeupDeclined':
      return 'Доступна отработка';
    case 'makeupBooked':
      return 'Отработка в расписании';
    case 'late':
      return 'Занятие списано';
    default:
      return 'Отменено клубом';
  }
}

export const hasOpenMakeup = (status: Status | null): boolean =>
  status?.kind === 'withMakeup' || status?.kind === 'makeupDeclined';
export const needsAttention = (status: Status): boolean => !hasOpenMakeup(status);
export const hasBookedNewDate = (status: Status | null): boolean =>
  status?.kind === 'makeupBooked' || status?.kind === 'clubReplacementAccepted';
export const isClubCancellation = (status: Status | null): boolean =>
  status?.kind === 'clubReplacement' ||
  status?.kind === 'clubReplacementAccepted' ||
  status?.kind === 'clubReplacementDeclined' ||
  status?.kind === 'clubAwaiting';

/** What a cancellation now would do: keep the training for a make-up, or write it off. Null once it started. */
export function playerCancellation(startsAt: number, now: number): 'withMakeup' | 'late' | null {
  if (now >= startsAt) return null;
  return now <= startsAt - CANCEL_WINDOW_MS ? 'withMakeup' : 'late';
}

export interface Training {
  /** The day it is on: its own, or the new day of a booked make-up or replacement. */
  startsAt: number;
  court: Court;
  durationMinutes: number;
  /** The player's own session (the source of a make-up or replacement). */
  sourceId: string;
  /** For a booked make-up or replacement, the session it takes place in. */
  bookedId?: string;
  /** The day of the training this one makes up or replaces. */
  replaces?: number;
  isMakeup: boolean;
  cancelNote: string | null;
  /** The club called the session off: the dates it offered instead, still with room. */
  clubCancelled: boolean;
  replacements: SessionRef[];
}

export const trainingKey = (training: Training): string => training.bookedId ?? training.sourceId;

function statusOf(session: ScheduleSession): Status | null {
  const target = session.target ? ms(session.target.starts_at) : null;
  switch (session.status) {
    case 'cancelled_with_makeup':
      return { kind: 'withMakeup' };
    case 'cancelled_late':
      return { kind: 'late' };
    case 'makeup_booked':
      return target !== null ? { kind: 'makeupBooked', date: target } : null;
    case 'makeup_declined':
      return { kind: 'makeupDeclined' };
    case 'replacement_accepted':
      return target !== null ? { kind: 'clubReplacementAccepted', date: target } : null;
    case 'replacement_declined':
      return { kind: 'clubReplacementDeclined' };
    case 'awaiting_replacement':
      return { kind: 'clubAwaiting' };
    default:
      break;
  }
  if (session.club_cancelled) {
    const dates = session.replacements.map((r) => ms(r.starts_at)).sort((a, b) => a - b);
    return dates.length ? { kind: 'clubReplacement', dates } : { kind: 'clubAwaiting' };
  }
  return null;
}

export class PlayerSchedule {
  readonly sessions: Training[];
  readonly statuses = new Map<string, Status>();
  /** Month start → weekly frequency paid for it (the larger pass, as the server counts). */
  readonly paidMonths = new Map<number, number>();
  /** Free places in other groups for make-ups: start → session id. */
  readonly makeupSlots = new Map<number, string>();
  readonly frequency: number;
  private readonly bySource = new Map<string, ScheduleSession>();

  constructor(readonly raw: Schedule) {
    this.frequency = raw.frequency;
    this.sessions = raw.sessions.map((session) => {
      this.bySource.set(session.id, session);
      const status = statusOf(session);
      if (status) this.statuses.set(session.id, status);
      return {
        startsAt: ms(session.starts_at),
        court: session.court,
        durationMinutes: session.duration_minutes,
        sourceId: session.id,
        isMakeup: false,
        cancelNote: session.cancel_note,
        clubCancelled: session.club_cancelled,
        replacements: session.replacements,
      };
    });
    for (const slot of raw.makeup_slots) this.makeupSlots.set(ms(slot.starts_at), slot.id);
    // A booked make-up's own place counts as a slot too, so its card shows it as chosen.
    for (const session of raw.sessions) if (session.target) this.makeupSlots.set(ms(session.target.starts_at), session.target.id);
    for (const { month, frequency } of raw.paid_months) {
      const start = monthStart(ms(month));
      const f = Math.min(8, Math.max(1, frequency));
      this.paidMonths.set(start, Math.max(this.paidMonths.get(start) ?? 0, f));
    }
  }

  get isInGroup(): boolean {
    return this.frequency > 0;
  }

  status(training: Training): Status | null {
    return training.bookedId ? null : (this.statuses.get(training.sourceId) ?? null);
  }

  source(training: Training): ScheduleSession | undefined {
    return this.bySource.get(training.sourceId);
  }

  /** Whether the month the training belongs to is paid; a booked make-up counts by the month it makes up. */
  isPaid(training: Training): boolean {
    return this.paidMonths.has(monthStart(training.replaces ?? training.startsAt));
  }

  /** The player's sessions, and every make-up or replacement booked on another day as a training of its own. */
  get withBookings(): Training[] {
    const result = [...this.sessions];
    const occupied = new Set(result.map((t) => t.startsAt));
    for (const original of this.sessions) {
      const status = this.status(original);
      if (status?.kind !== 'makeupBooked' && status?.kind !== 'clubReplacementAccepted') continue;
      const target = this.bySource.get(original.sourceId)?.target;
      if (!target || occupied.has(status.date)) continue;
      occupied.add(status.date);
      result.push({
        startsAt: status.date,
        court: target.court ?? original.court,
        durationMinutes: original.durationMinutes,
        sourceId: original.sourceId,
        bookedId: target.id,
        replaces: original.startsAt,
        isMakeup: status.kind === 'makeupBooked',
        cancelNote: null,
        clubCancelled: false,
        replacements: [],
      });
    }
    return result;
  }

  get pendingMakeups(): Training[] {
    return this.sessions.filter((t) => hasOpenMakeup(this.status(t))).sort((a, b) => a.startsAt - b.startsAt);
  }

  /**
   * The first instant a make-up can no longer be booked for: the end of the training's month, or of the next one
   * for up to four (and no more than the weekly frequency) of the month's make-ups when the next month is paid too.
   */
  makeupDeadline(original: number): number {
    const sourceStart = monthStart(original);
    const sourceEnd = monthEnd(original);
    const frequency = this.paidMonths.get(sourceStart);
    if (frequency === undefined || !this.paidMonths.has(sourceEnd)) return sourceEnd;
    const nextEnd = monthEnd(sourceEnd);
    const used = this.sessions.filter((t) => {
      const status = this.status(t);
      return (
        t.startsAt >= sourceStart && t.startsAt < sourceEnd && status?.kind === 'makeupBooked' && status.date >= sourceEnd && status.date < nextEnd
      );
    }).length;
    const remaining = Math.max(0, Math.min(4, frequency) - used);
    const transferable = this.pendingMakeups.filter((t) => t.startsAt >= sourceStart && t.startsAt < sourceEnd).slice(0, remaining);
    return transferable.some((t) => t.startsAt === original) ? nextEnd : sourceEnd;
  }

  /** Up to three free places for a make-up, after the training and before its deadline. */
  makeupOptions(training: Training, now: number): number[] {
    if (this.status(training)?.kind !== 'withMakeup') return [];
    const deadline = this.makeupDeadline(training.startsAt);
    const occupied = new Set(this.withBookings.map((t) => t.startsAt));
    return [...this.makeupSlots.keys()]
      .filter((d) => d > Math.max(now, training.startsAt) && d < deadline && !occupied.has(d))
      .sort((a, b) => a - b)
      .slice(0, 3);
  }

  /** The session id behind a make-up place or a replacement date. */
  slotId(training: Training, date: number): string | undefined {
    const status = this.status(training);
    if (status?.kind === 'clubReplacement') {
      return this.source(training)?.replacements.find((r) => ms(r.starts_at) === date)?.id;
    }
    return this.makeupSlots.get(date);
  }

  awaitingClubReplacements(pass: PassQuote): number {
    const dates = new Set(pass.sessions);
    return this.sessions.filter((t) => {
      if (!dates.has(t.startsAt)) return false;
      const kind = this.status(t)?.kind;
      return kind === 'clubReplacement' || kind === 'clubReplacementDeclined' || kind === 'clubAwaiting';
    }).length;
  }

  /** Called off in time and not booked yet, while a make-up can still be booked: still owed. */
  awaitingMakeups(pass: PassQuote, now: number): number {
    const dates = new Set(pass.sessions);
    return this.pendingMakeups.filter((t) => dates.has(t.startsAt) && this.makeupDeadline(t.startsAt) > now).length;
  }

  /** The pass's trainings still owed: to come, the club's to replace, and the ones waiting for a make-up. */
  remainingSessions(pass: PassQuote, now: number): number {
    const dates = new Set(pass.sessions);
    const upcoming = this.withBookings.filter(
      (t) => t.startsAt > now && this.status(t) === null && dates.has(t.replaces ?? t.startsAt),
    ).length;
    return Math.min(pass.count, upcoming + this.awaitingClubReplacements(pass) + this.awaitingMakeups(pass, now));
  }

  /**
   * The schedule's strip: last month's and this month's trainings from their first day, and every one after; the
   * past ones stay to the left of the next one. A training moved to another day shows once, on its new day.
   */
  carousel(now: number): Training[] {
    const start = addMonths(monthStart(now), -1);
    return this.withBookings
      .filter((t) => !hasBookedNewDate(this.status(t)))
      .filter((t) => t.startsAt >= start || t.startsAt > now)
      .sort((a, b) => a.startsAt - b.startsAt);
  }
}

// MARK: Passes

/** A paid pass as the membership card reads it. */
export interface PassQuote {
  kind: Quote['kind'];
  frequency: number;
  months: { start: number; sessions: number[]; sessionPrice: number }[];
  savings: number;
  price: number;
  periodStart: number;
  /** The first instant after the pass's last month. */
  validUntil: number;
  sessions: number[];
  count: number;
}

export function passQuote(quote: Quote, price = quote.price): PassQuote | null {
  if (!quote.months.length) return null;
  const months = quote.months.map((m) => ({ start: ms(m.start), sessions: m.starts.map(ms), sessionPrice: m.session_price }));
  const sessions = months.flatMap((m) => m.sessions);
  return {
    kind: quote.kind,
    frequency: Math.min(8, Math.max(1, quote.frequency)),
    months,
    savings: quote.savings,
    price,
    periodStart: months[0].start,
    validUntil: monthEnd(months[months.length - 1].start),
    sessions,
    count: sessions.length,
  };
}
