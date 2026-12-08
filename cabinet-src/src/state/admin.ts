import { computed, signal, type Signal } from '@preact/signals';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { backend, removeFolder, rpc } from '../lib/backend';
import { ApiError, messageOf, toApiError } from '../lib/errors';
import type {
  AdminFrequencyRequest,
  AdminPayment,
  AdminPlayer,
  AdminPlayerDetail,
  AdminSession,
  Applicant,
  Catalog,
  ClosedGroups,
  GroupDetail,
  Message,
  Roster,
  Thread,
  TransferDetails,
  TrialRequest,
} from '../lib/models';
import { addDays, iso, isoDay, parts, startOfDay } from '../lib/moscow';
import { infoBox } from '../ui/overlays';
import { ChatThread, readMarksSent } from './chat';

/**
 * The club's view of everything, as the app's `AdminStore`: loaded on demand, shown at once from what is already
 * here, refreshed after each change. A list that has loaded once keeps showing while it refreshes; a failure then
 * says so in an alert instead of taking the list away.
 */

export type Load<T> = { state: 'loading' } | { state: 'loaded'; value: T } | { state: 'failed'; error: string };

const loading = <T>(): Load<T> => ({ state: 'loading' });
export const valueOf = <T>(load: Load<T>): T | null => (load.state === 'loaded' ? load.value : null);

export const threads = signal<Load<Thread[]>>(loading());
export const players = signal<Load<AdminPlayer[]>>(loading());
export const applicants = signal<Load<Applicant[]>>(loading());
export const catalog = signal<Load<Catalog>>(loading());
export const payments = signal<Load<AdminPayment[]>>(loading());
export const trials = signal<Load<TrialRequest[]>>(loading());
export const frequencyRequests = signal<Load<AdminFrequencyRequest[]>>(loading());
/** The three weeks from today, kept for replacements and make-ups. */
export const sessions = signal<Load<AdminSession[]>>(loading());
/** Grows whenever groups change what trainings there are or who comes: the schedule reloads its weeks on it. */
export const scheduleRevision = signal(0);

/** The search the shown list answers: an empty state is true only for this one. */
export const threadsQuery = signal('');
export const playersQuery = signal('');

export const unreadThreads = computed(() => (valueOf(threads.value) ?? []).filter((t) => t.unread > 0).length);
export const newTrials = computed(() => (valueOf(trials.value) ?? []).filter((t) => t.status === 'new').length);
export const openFrequencyRequests = computed(() => (valueOf(frequencyRequests.value) ?? []).filter((r) => r.status === 'pending').length);
export const pendingPayments = computed(() => (valueOf(payments.value) ?? []).filter((p) => p.status === 'pending').length);

/** Says what went wrong once, the way the app's store shows its error alert. */
function report(error: unknown): void {
  void infoBox('Tennis ID', messageOf(error));
}

async function fetchInto<T>(target: Signal<Load<T>>, work: () => Promise<T>): Promise<boolean> {
  try {
    const value = await work();
    target.value = { state: 'loaded', value };
    return true;
  } catch (error) {
    if (target.value.state === 'loaded') report(error);
    else target.value = { state: 'failed', error: messageOf(error) };
    return false;
  }
}

// MARK: Lists

let threadsSearch = '';
let threadsRun = 0;
export async function loadThreads(search?: string): Promise<void> {
  const query = (search ?? threadsSearch).trim();
  threadsSearch = query;
  const run = ++threadsRun;
  const asked = readMarksSent();
  try {
    const list = await rpc<Thread[]>('tennis_admin_threads', { p_search: query || null });
    if (run !== threadsRun) return;
    // A chat read while the list was on its way is counted as the screen has it, not as the server had it.
    const counted = (list ?? []).map((t) => {
      const open = conversations.get(t.player.id);
      return open?.readSince(asked) && t.unread > open.unread.value ? { ...t, unread: open.unread.value } : t;
    });
    threads.value = { state: 'loaded', value: counted };
    threadsQuery.value = query;
  } catch (error) {
    if (run !== threadsRun) return;
    if (threads.value.state === 'loaded') {
      if (search !== undefined) report(error);
    } else threads.value = { state: 'failed', error: messageOf(error) };
  }
}

let playersRun = 0;
export async function loadPlayers(search = ''): Promise<void> {
  const query = search.trim();
  const run = ++playersRun;
  try {
    const [list, waiting] = await Promise.all([
      rpc<AdminPlayer[]>('tennis_admin_players', { p_search: query || null }),
      query ? Promise.resolve(null) : rpc<Applicant[]>('tennis_admin_applicants'),
    ]);
    if (run !== playersRun) return;
    players.value = { state: 'loaded', value: list ?? [] };
    playersQuery.value = query;
    if (waiting) applicants.value = { state: 'loaded', value: waiting };
  } catch (error) {
    if (run !== playersRun) return;
    if (players.value.state === 'loaded') report(error);
    else players.value = { state: 'failed', error: messageOf(error) };
    if (applicants.value.state === 'loading') applicants.value = { state: 'failed', error: messageOf(error) };
  }
}

/** Groups and courts that are being deleted stay out of the lists even if they reload before the server is done. */
const leaving = { groups: new Set<string>(), courts: new Set<string>() };
export async function loadCatalog(): Promise<void> {
  await fetchInto(catalog, async () => {
    const value = await rpc<Catalog>('tennis_admin_catalog');
    return {
      courts: value.courts.filter((c) => !leaving.courts.has(c.id)),
      groups: value.groups.filter((g) => !leaving.groups.has(g.id)),
    };
  });
}

export const loadPayments = () => fetchInto(payments, () => rpc<AdminPayment[]>('tennis_admin_payments', { p_status: null }));
export const loadTrials = () => fetchInto(trials, () => rpc<TrialRequest[]>('tennis_trial_requests'));
export const loadFrequencyRequests = () =>
  fetchInto(frequencyRequests, async () => (await rpc<AdminFrequencyRequest[] | null>('tennis_admin_frequency_requests')) ?? []);

export async function loadSessions(): Promise<void> {
  const from = startOfDay(Date.now());
  await fetchInto(sessions, () => rpc<AdminSession[]>('tennis_admin_sessions', { p_from: iso(from), p_to: iso(addDays(from, 21)) }));
}

/** A week of trainings for the schedule's strip. */
export function weekSessions(from: number): Promise<AdminSession[]> {
  return rpc<AdminSession[]>('tennis_admin_sessions', { p_from: iso(from), p_to: iso(addDays(from, 7)) });
}

/** One training with the three weeks after it, for a card opened from a player's page. */
export async function sessionContext(id: string, at: number): Promise<{ session: AdminSession; all: AdminSession[] } | null> {
  const from = Math.min(at, Date.now()) - 3600_000;
  const to = Math.max(at, Date.now()) + 22 * 86400_000;
  try {
    const all = await rpc<AdminSession[]>('tennis_admin_sessions', { p_from: iso(from), p_to: iso(to) });
    const session = all.find((s) => s.id === id);
    return session ? { session, all } : null;
  } catch (error) {
    report(error);
    return null;
  }
}

export const roster = (session: string) => rpc<Roster>('tennis_admin_roster', { p_session: session });

export async function playerDetail(id: string): Promise<AdminPlayerDetail | null> {
  try {
    return await rpc<AdminPlayerDetail>('tennis_admin_player', { p_player: id });
  } catch (error) {
    report(error);
    return null;
  }
}

export async function groupDetail(id: string): Promise<GroupDetail | null> {
  try {
    return await rpc<GroupDetail>('tennis_admin_group', { p_group: id });
  } catch (error) {
    report(error);
    return null;
  }
}

// MARK: Changes

/** Runs a change; a refusal is said in an alert. True when the server took it. */
export async function run(work: () => Promise<unknown>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    report(error);
    return false;
  }
}

/** Who is in which group shows on the groups, the players and their cards: all are fresh after a change. */
async function refreshRosters(): Promise<void> {
  scheduleRevision.value += 1;
  await Promise.all([loadCatalog(), loadPlayers(playersQuery.value)]);
}

export const cancelSession = (session: string, note: string, replacements: string[]) =>
  run(() => rpc('tennis_admin_cancel_session', { p_session: session, p_note: note, p_replacements: replacements }));

export const restoreSession = (session: string) => run(() => rpc('tennis_admin_restore_session', { p_session: session }));

/** The bill reads paid at once, the player's mark goes; a refusal puts both back. */
export async function confirmPayment(payment: string, method: 'cash' | 'transfer'): Promise<boolean> {
  const before = { bills: payments.value, people: players.value };
  const bills = valueOf(payments.value);
  const bill = bills?.find((b) => b.id === payment);
  if (bills && bill) {
    const paid = bills.map((b) => (b.id === payment ? { ...b, status: 'succeeded', method, paid_at: new Date().toISOString() } : b));
    payments.value = { state: 'loaded', value: paid };
    const owes = paid.some((b) => b.player.id === bill.player.id && b.status === 'pending');
    const people = valueOf(players.value);
    if (people) players.value = { state: 'loaded', value: people.map((p) => (p.id === bill.player.id ? { ...p, pending_payment: owes } : p)) };
  }
  const done = await run(() => rpc('tennis_admin_confirm_payment', { p_payment: payment, p_method: method }));
  if (done) await Promise.all([loadPayments(), loadPlayers(playersQuery.value)]);
  else {
    payments.value = before.bills;
    players.value = before.people;
  }
  return done;
}

export async function bookMakeup(player: string, source: string, target: string): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_book_makeup', { p_player: player, p_source: source, p_target: target }));
  if (done) scheduleRevision.value += 1;
  return done;
}

export async function offerMakeups(player: string, source: string, targets: string[]): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_offer_makeups', { p_player: player, p_source: source, p_targets: targets }));
  if (done) scheduleRevision.value += 1;
  return done;
}

export async function setAbsence(session: string, player: string, status: string | null): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_set_absence', { p_session: session, p_player: player, p_status: status }));
  if (done) scheduleRevision.value += 1;
  return done;
}

export async function setLevel(player: string, level: string | null): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_set_level', { p_player: player, p_level: level }));
  if (done) await Promise.all([loadPlayers(playersQuery.value), loadCatalog()]);
  return done;
}

export async function setMember(group: string, player: string, member: boolean): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_set_member', { p_group: group, p_player: player, p_member: member, p_from: null }));
  if (done) await refreshRosters();
  return done;
}

export async function setMembers(group: string, list: string[], member: boolean, beyondPlaces = false): Promise<boolean> {
  const done = await run(() =>
    rpc('tennis_admin_set_members', { p_group: group, p_players: list, p_member: member, p_beyond_places: beyondPlaces }),
  );
  if (done) await refreshRosters();
  return done;
}

export async function moveMember(player: string, from: string, to: string, beyondPlaces = false): Promise<boolean> {
  const done = await run(() =>
    rpc('tennis_admin_move_member', { p_player: player, p_from: from, p_to: to, p_beyond_places: beyondPlaces }),
  );
  if (done) await refreshRosters();
  return done;
}

export async function saveCourt(id: string | null, name: string, address: string): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_save_court', { p_id: id, p_name: name, p_address: address, p_short_address: null }));
  if (done) await loadCatalog();
  return done;
}

export interface GroupForm {
  title: string;
  court: string;
  weekday: number;
  time: string;
  duration: number;
  capacity: number;
  coach: string;
}

export async function saveGroup(id: string | null, form: GroupForm): Promise<boolean> {
  const done = await run(() =>
    rpc('tennis_admin_save_group', {
      p_id: id,
      p_title: form.title,
      p_court: form.court,
      p_weekday: form.weekday,
      p_starts_at: form.time,
      p_duration: form.duration,
      p_capacity: form.capacity,
      p_coach: form.coach,
    }),
  );
  if (done) {
    scheduleRevision.value += 1;
    await loadCatalog();
  }
  return done;
}

/** Takes groups and courts off the lists at once, while the server works; a refusal brings them back. */
function drop(groups: string[], courts: string[]): void {
  groups.forEach((g) => leaving.groups.add(g));
  courts.forEach((c) => leaving.courts.add(c));
  const current = valueOf(catalog.value);
  if (current) {
    catalog.value = {
      state: 'loaded',
      value: { courts: current.courts.filter((c) => !courts.includes(c.id)), groups: current.groups.filter((g) => !groups.includes(g.id)) },
    };
  }
}

export async function closeGroups(ids: string[]): Promise<ClosedGroups | null> {
  drop(ids, []);
  try {
    const result = await rpc<ClosedGroups>('tennis_admin_archive_groups', { p_groups: ids });
    ids.forEach((g) => leaving.groups.delete(g));
    await refreshRosters();
    return result;
  } catch (error) {
    ids.forEach((g) => leaving.groups.delete(g));
    report(error);
    await loadCatalog();
    return null;
  }
}

export async function closeCourts(ids: string[]): Promise<boolean> {
  drop([], ids);
  const done = await run(() => rpc('tennis_admin_archive_courts', { p_courts: ids }));
  ids.forEach((c) => leaving.courts.delete(c));
  await loadCatalog();
  return done;
}

/** Lays out trainings for the given groups (all open ones when null) from today through the given day. */
export async function generateAll(groups: string[] | null, through: number): Promise<number | null> {
  try {
    const made = await rpc<number>('tennis_admin_generate_all', {
      p_groups: groups,
      p_from: isoDay(startOfDay(Date.now())),
      p_to: isoDay(through),
    });
    if (made > 0) scheduleRevision.value += 1;
    return made;
  } catch (error) {
    report(error);
    return null;
  }
}

export async function generateGroup(group: string, through: number): Promise<number | null> {
  try {
    const made = await rpc<number>('tennis_admin_generate_sessions', {
      p_group: group,
      p_from: isoDay(startOfDay(Date.now())),
      p_to: isoDay(through),
    });
    if (made > 0) scheduleRevision.value += 1;
    return made;
  } catch (error) {
    report(error);
    return null;
  }
}

export async function cancelDay(day: number, note: string, court: string | null): Promise<number | null> {
  try {
    return await rpc<number>('tennis_admin_cancel_day', { p_day: isoDay(day), p_note: note, p_court: court });
  } catch (error) {
    report(error);
    return null;
  }
}

/** The new mark shows at once; the list comes back from the server, or as it was if the server refuses. */
export async function setTrialStatus(id: string, status: string): Promise<boolean> {
  const before = trials.value;
  const list = valueOf(before);
  if (list) trials.value = { state: 'loaded', value: list.map((t) => (t.id === id ? { ...t, status, status_at: new Date().toISOString() } : t)) };
  const done = await run(() => rpc('tennis_set_trial_status', { p_id: id, p_status: status }));
  if (!done) trials.value = before;
  return done;
}

export async function deleteTrial(id: string): Promise<boolean> {
  const done = await run(() => rpc('tennis_delete_trial_request', { p_id: id }));
  const list = valueOf(trials.value);
  if (done && list) trials.value = { state: 'loaded', value: list.filter((t) => t.id !== id) };
  return done;
}

/**
 * The club deletes a player's account at their request (a letter from the account's address): first the chat's
 * photos and files, then the account itself, with a line in the deletion log. Throws what went wrong.
 */
export async function deletePlayer(id: string, reason: string): Promise<void> {
  await removeFolder(id).catch((error: unknown) => {
    const failure = toApiError(error);
    throw failure.code === 'network' ? failure : new ApiError('storage', 'Не удалось удалить фото и файлы игрока, аккаунт не удалён. Попробуйте ещё раз.');
  });
  await rpc('tennis_admin_delete_player', { p_id: id, p_reason: reason.trim() || null });
  const drop = <T>(load: Signal<Load<T[]>>, keep: (item: T) => boolean) => {
    const list = valueOf(load.value);
    if (list) load.value = { state: 'loaded', value: list.filter(keep) };
  };
  drop(players, (p) => p.id !== id);
  drop(applicants, (a) => a.id !== id);
  drop(threads, (t) => t.player.id !== id);
  drop(payments, (p) => p.player.id !== id);
  drop(frequencyRequests, (r) => r.player_id !== id);
  void loadPlayers(playersQuery.value);
}

/** «Сделано» or «Отклонить», with the club's words if any: the player gets them in a notification. */
export async function decideFrequencyRequest(id: string, status: 'done' | 'declined', reply: string): Promise<boolean> {
  const done = await run(() => rpc('tennis_admin_decide_frequency_request', { p_id: id, p_status: status, p_reply: reply.trim() || null }));
  if (done) {
    const list = valueOf(frequencyRequests.value);
    const at = new Date().toISOString();
    if (list) frequencyRequests.value = { state: 'loaded', value: list.map((r) => (r.id === id ? { ...r, status, reply: reply.trim() || null, decided_at: at } : r)) };
    void loadFrequencyRequests();
  }
  return done;
}

export async function saveTransferDetails(details: TransferDetails): Promise<TransferDetails> {
  return rpc<TransferDetails>('tennis_admin_set_transfer_details', {
    p_phone: details.phone,
    p_banks: details.banks,
    p_recipient: details.recipient,
  });
}

/** The chat's unread mark goes at once when the club opens it. */
export function markThreadRead(player: string): void {
  const list = valueOf(threads.value);
  if (list?.some((t) => t.player.id === player && t.unread > 0)) {
    threads.value = { state: 'loaded', value: list.map((t) => (t.player.id === player ? { ...t, unread: 0 } : t)) };
  }
}

// MARK: Chats

const conversations = new Map<string, ChatThread>();

/** One conversation per player for the whole visit: going back and forth keeps its messages and its draft. */
export function conversation(player: string): ChatThread {
  let thread = conversations.get(player);
  if (!thread) {
    thread = new ChatThread(player, true);
    thread.onSent = (message) => showSent(player, message);
    conversations.set(player, thread);
  }
  return thread;
}

/** The club's answer is the chat's last message in the list at once, not when the feed or the next poll brings it. */
function showSent(player: string, message: Message): void {
  const list = valueOf(threads.value);
  const row = list?.find((t) => t.player.id === player);
  if (!list || !row) {
    void loadThreads();
    return;
  }
  const last = { ...row, last: message, last_at: message.created_at };
  threads.value = { state: 'loaded', value: [last, ...list.filter((t) => t !== row)] };
}

let feed: RealtimeChannel | null = null;
let pollTimer = 0;

function subscribeFeed(): void {
  feed = backend.client
    .channel('tennis-admin-support')
    .on('postgres_changes', { event: 'INSERT', schema: 'tennis', table: 'support_messages' }, () => void loadThreads())
    .subscribe();
}

function schedulePoll(): void {
  window.clearTimeout(pollTimer);
  // The live feed carries new messages; once a minute the list is asked again, in case the feed missed one.
  pollTimer = window.setTimeout(async () => {
    await loadThreads();
    schedulePoll();
  }, 60000);
}

const onVisible = () => {
  if (document.visibilityState === 'visible') {
    void loadThreads();
    void loadPayments();
    void loadTrials();
    void loadFrequencyRequests();
  }
  schedulePoll();
};

/** The badges of the club's tabs follow the server for the whole visit. */
export function startAdmin(): void {
  void loadThreads('');
  void loadPayments();
  void loadTrials();
  void loadFrequencyRequests();
  void loadPlayers();
  void loadCatalog();
  subscribeFeed();
  schedulePoll();
  document.addEventListener('visibilitychange', onVisible);
}

/** A pull on the page: every list of the club's panel comes again from the server, the shown ones kept meanwhile. */
export async function refreshAdmin(): Promise<void> {
  await Promise.all([loadThreads(), loadPayments(), loadTrials(), loadFrequencyRequests(), loadPlayers(playersQuery.value), loadCatalog(), loadSessions()]);
}

export function stopAdmin(): void {
  if (feed) void backend.client.removeChannel(feed);
  feed = null;
  window.clearTimeout(pollTimer);
  document.removeEventListener('visibilitychange', onVisible);
  conversations.forEach((c) => c.stop());
  conversations.clear();
  for (const target of [threads, players, applicants, catalog, payments, trials, frequencyRequests, sessions] as Signal<Load<unknown>>[]) {
    target.value = loading();
  }
  threadsQuery.value = '';
  playersQuery.value = '';
  threadsSearch = '';
}

/** Monday of the week, in Moscow. */
export function weekStart(at: number): number {
  const day = startOfDay(at);
  return addDays(day, 1 - parts(day).weekday);
}
