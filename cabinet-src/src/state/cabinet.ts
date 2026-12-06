import { computed, signal } from '@preact/signals';
import { awaitSecondStep } from '../lib/auth';
import { kept, keptTime, rpc, setGate } from '../lib/backend';
import { isNetworkError, messageOf } from '../lib/errors';
import type { FrequencyRequest, Pass, Payment, PaymentStart, Profile, Quote, Schedule, TransferDetails } from '../lib/models';
import { addMonths, iso, monthName, monthStart, ms } from '../lib/moscow';
import { PlayerSchedule, passQuote, type PassQuote, type Training } from '../lib/schedule';

/**
 * The signed-in person's cabinet as the server keeps it (`LivePlayerStore.swift`): the profile for everyone, and
 * for a player the schedule, the passes and what comes next to pay. A change shows the server's answer; a refusal
 * says why and puts back what was there.
 */

export type Phase = 'loading' | 'ready' | 'failed';

export const phase = signal<Phase>('loading');
export const loadError = signal<string>('');
export const profile = signal<Profile | null>(null);
export const schedule = signal<PlayerSchedule>(new PlayerSchedule({ sessions: [], makeup_slots: [], paid_months: [], frequency: 0 }));
export const passes = signal<Pass[]>([]);
export const nextQuote = signal<Quote | null>(null);
/** When the shown cabinet was last fresh, while the server cannot be reached: «Нет связи · расписание на 18:40». */
export const staleSince = signal<number | null>(null);
/** A training changed this moment and not yet answered by the server: its card shows it at work. */
export const pendingKey = signal<string | null>(null);

export const isAdmin = computed(() => profile.value?.role === 'admin');

export const isInGroup = computed(() => schedule.value.isInGroup);

// The club's call refused before the second step of sign-in: the code screen, not an error, and then the call again.
setGate((failure) => (failure.code === 'not_allowed' && isAdmin.value ? awaitSecondStep() : null));

export const paidPasses = computed<PassQuote[]>(() =>
  passes.value
    .filter((p) => p.status === 'paid' && p.quote)
    .map((p) => passQuote(p.quote as Quote, p.price))
    .filter((p): p is PassQuote => p !== null),
);

export const pendingPayment = computed<{ payment: Payment; title: string } | null>(() => {
  for (const pass of passes.value) {
    const payment = pass.payments?.find((p) => p.status === 'pending');
    if (payment) return { payment, title: pass.quote ? billTitle(pass.quote) : 'Абонемент' };
  }
  return null;
});

/** Whether the next training falls in a month not paid yet, with no bill waiting for it. */
export const needsPayment = computed(() => {
  const s = schedule.value;
  if (!s.isInGroup || pendingPayment.value) return false;
  const now = Date.now();
  const next = s.sessions.filter((t) => t.startsAt > now && s.status(t) === null).sort((a, b) => a.startsAt - b.startsAt)[0];
  return next ? !s.isPaid(next) : false;
});

/** From the start of last month to three months ahead: make-ups reach into the month after next. */
function scheduleRange(): [string, string] {
  const month = monthStart(Date.now());
  return [iso(addMonths(month, -1)), iso(addMonths(month, 3))];
}

function apply(next: { profile?: Profile; schedule?: Schedule; passes?: Pass[] }): void {
  if (next.profile) profile.value = next.profile;
  if (next.schedule) schedule.value = new PlayerSchedule(next.schedule);
  if (next.passes) passes.value = next.passes;
}

/** The last cabinet kept in the browser, for a player already in a group: shown at once while the fresh one loads. */
function showKept(): boolean {
  const me = kept<Profile>('tennis_me');
  const s = kept<Schedule>('tennis_schedule');
  const p = kept<Pass[]>('tennis_my_passes');
  if (!me || me.role === 'admin' || !s || s.frequency <= 0 || !p) return false;
  apply({ profile: me, schedule: s, passes: p });
  keptAt = keptTime('tennis_schedule') ?? Date.now();
  return true;
}

let loading: Promise<void> | null = null;
/**
 * Which load is the current one: a newer load (`fresh`) or the end of the session (`reset`) moves it on, and the
 * answers of an older one, still on their way, are dropped instead of drawn over the newer cabinet.
 */
let generation = 0;
/** When the cabinet on the screen came from the server. */
let keptAt = Date.now();

/**
 * Loads everything; with `quietly`, the screens keep what they show while it refreshes. A load already on its way
 * is shared, unless `fresh`: after a change the cabinet needs answers asked after it, so a new load starts and the
 * older one's answers are dropped.
 */
export function load(quietly = false, fresh = false): Promise<void> {
  if (loading && !fresh) return loading;
  generation += 1;
  const current = generation;
  const stale = () => current !== generation;
  loading = (async () => {
    if (!quietly || phase.value !== 'ready') phase.value = 'loading';
    if (phase.value === 'loading' && !profile.value && showKept()) phase.value = 'ready';
    try {
      const me = await rpc<Profile>('tennis_me');
      if (stale()) return;
      profile.value = me;
      if (me.role === 'admin') {
        phase.value = 'ready';
        return;
      }
      const [from, to] = scheduleRange();
      const [s, p, q] = await Promise.all([
        rpc<Schedule>('tennis_schedule', { p_from: from, p_to: to }),
        rpc<Pass[]>('tennis_my_passes'),
        rpc<Quote | null>('tennis_quote', { p_kind: 'month' }).catch(() => null),
      ]);
      if (stale()) return;
      apply({ schedule: s, passes: p });
      nextQuote.value = q;
      phase.value = 'ready';
      staleSince.value = null;
      keptAt = Date.now();
    } catch (error) {
      if (stale()) return;
      if (phase.value === 'ready' && isNetworkError(error)) staleSince.value = keptAt;
      // What is shown stays when the network fails: only a cabinet with nothing to show says so.
      if (phase.value !== 'ready') {
        loadError.value = messageOf(error);
        phase.value = 'failed';
      }
    } finally {
      if (!stale()) loading = null;
    }
  })();
  return loading;
}

export function reset(): void {
  generation += 1;
  loading = null;
  phase.value = 'loading';
  profile.value = null;
  schedule.value = new PlayerSchedule({ sessions: [], makeup_slots: [], paid_months: [], frequency: 0 });
  passes.value = [];
  nextQuote.value = null;
  staleSince.value = null;
}

// MARK: Changes from the screens

/** Runs one change on the server, then reloads; a refusal comes back as the message to show. */
async function change(key: string, work: () => Promise<unknown>): Promise<string | null> {
  pendingKey.value = key;
  try {
    await work();
    return null;
  } catch (error) {
    return messageOf(error);
  } finally {
    await load(true, true);
    pendingKey.value = null;
  }
}

export const cancelTraining = (t: Training) => change(t.sourceId, () => rpc('tennis_cancel_session', { p_session: t.sourceId }));

/**
 * A booked make-up or replacement called off on its new day: a day or more ahead the training is owed again as a
 * make-up, later it is spent (the server decides).
 */
export const cancelBooking = (t: Training) => change(t.sourceId, () => rpc('tennis_cancel_booking', { p_source: t.sourceId }));

/** Coming after all to a training called off, while its place is free. */
export const restoreSession = (t: Training) => change(t.sourceId, () => rpc('tennis_restore_session', { p_session: t.sourceId }));

export const bookMakeup = (t: Training, slot: string) =>
  change(t.sourceId, () => rpc('tennis_book_makeup', { p_source: t.sourceId, p_target: slot }));

export const declineMakeup = (t: Training) => change(t.sourceId, () => rpc('tennis_decline_makeup', { p_source: t.sourceId }));

export const chooseReplacement = (t: Training, target: string | null, wait = false) =>
  change(t.sourceId, () => rpc('tennis_choose_replacement', { p_source: t.sourceId, p_target: target, p_wait: wait }));

// MARK: Paying

export function quote(kind: string): Promise<Quote | null> {
  return rpc<Quote | null>('tennis_quote', { p_kind: kind }).catch(() => null);
}

/** Starts paying: the server prices the pass itself and opens a bill. */
export async function startPayment(kind: string): Promise<PaymentStart> {
  const start = await rpc<PaymentStart>('tennis_start_payment', { p_kind: kind });
  await load(true, true);
  return start;
}

export function transferDetails(): Promise<TransferDetails | null> {
  return rpc<TransferDetails | null>('tennis_transfer_details').catch(() => null);
}

/** The player's word that the money went: the club then knows which bill to look for. */
export async function reportPayment(payment: string): Promise<void> {
  await rpc('tennis_report_payment', { p_payment: payment });
  await load(true, true);
}

// MARK: Training more or less often

/** The open request, or the club's last answer to one: a cancelled request is the player's own and shows nothing. */
export const frequencyRequest = computed<FrequencyRequest | null>(() => {
  const request = profile.value?.frequency_request ?? null;
  return request && request.status !== 'cancelled' ? request : null;
});

function showRequest(request: FrequencyRequest | null): void {
  if (profile.value) profile.value = { ...profile.value, frequency_request: request };
}

/**
 * Asks the club for another weekly frequency, or changes the open request: the server keeps one per player, so
 * asking again is safe. The answer is the request as the server keeps it.
 */
export async function requestFrequency(frequency: number): Promise<FrequencyRequest> {
  const request = await rpc<FrequencyRequest>('tennis_request_frequency', { p_frequency: frequency });
  showRequest(request);
  void load(true, true);
  return request;
}

export async function cancelFrequencyRequest(): Promise<void> {
  await rpc('tennis_cancel_frequency_request');
  showRequest(null);
  void load(true, true);
}

// MARK: Profile and settings

export async function saveProfile(first: string, last: string, phone: string): Promise<void> {
  profile.value = await rpc<Profile>('tennis_update_profile', { p_first_name: first, p_last_name: last, p_phone: phone });
}

export async function saveSettings(settings: Partial<Record<keyof Profile, boolean>>): Promise<void> {
  profile.value = await rpc<Profile>('tennis_update_settings', { p_settings: settings });
}

export async function setAvatar(path: string | null): Promise<void> {
  profile.value = await rpc<Profile>('tennis_set_avatar', { p_path: path });
}

// MARK: Words for passes and bills

/** What a bill is for: «Абонемент на декабрь», «Абонемент на два месяца». */
export function billTitle(q: Quote): string {
  const first = q.months[0] ? monthName(ms(q.months[0].start)) : '';
  switch (q.kind) {
    case 'next_month':
      return `Абонемент на ${first}`;
    case 'two_months':
      return 'Абонемент на два месяца';
    case 'season':
      return 'Абонемент на сезон';
    default:
      return `Оплата за ${first}`;
  }
}
