/** What the server sends, as `public.tennis_*` functions answer. Dates are ISO strings. */

export interface Profile {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  avatar_path: string | null;
  role: 'player' | 'admin' | string;
  notify_trainings: boolean;
  notify_subscription: boolean;
  notify_support: boolean;
  remind_day_before: boolean;
  remind_two_hours: boolean;
  created_at: string;
  level?: string | null;
  /** The player's request to train more or less often: open, or the last one the club answered in 30 days. */
  frequency_request?: FrequencyRequest | null;
}

export type FrequencyRequestStatus = 'pending' | 'done' | 'declined' | 'cancelled';

export interface FrequencyRequest {
  id: string;
  from: number;
  to: number;
  status: FrequencyRequestStatus | string;
  reply: string | null;
  created_at: string;
  decided_at: string | null;
}

/** A frequency request as the club sees it, with whose it is. */
export interface AdminFrequencyRequest extends FrequencyRequest {
  player_id: string;
  player_name?: string | null;
  /** How many trainings a week the player has now. */
  current?: number | null;
  updated_at?: string | null;
}

export interface Court {
  id: string;
  name: string;
  address: string;
  short_address?: string | null;
  photo_asset?: string | null;
}

export interface SessionRef {
  id: string;
  starts_at: string;
  court?: Court | null;
}

export type AttendanceStatus =
  | 'cancelled_with_makeup'
  | 'cancelled_late'
  | 'makeup_booked'
  | 'makeup_declined'
  | 'replacement_accepted'
  | 'replacement_declined'
  | 'awaiting_replacement'
  | 'no_show';

export interface ScheduleSession {
  id: string;
  starts_at: string;
  duration_minutes: number;
  court: Court;
  club_cancelled: boolean;
  cancel_note: string | null;
  replacements: SessionRef[];
  status: AttendanceStatus | null;
  target: SessionRef | null;
}

export interface Schedule {
  sessions: ScheduleSession[];
  makeup_slots: SessionRef[];
  paid_months: { month: string; frequency: number }[];
  frequency: number;
}

export type QuoteKind = 'single_visit' | 'remaining_month' | 'next_month' | 'two_months' | 'season' | 'month';

export interface QuoteMonth {
  start: string;
  session_ids: string[];
  starts: string[];
  session_price: number;
  count: number;
  subtotal: number;
}

export interface Quote {
  kind: QuoteKind;
  frequency: number;
  months: QuoteMonth[];
  subtotal: number;
  savings: number;
  price: number;
}

export interface Payment {
  id: string;
  pass_id: string;
  player_id?: string;
  amount: number;
  method: string;
  provider: string;
  status: 'pending' | 'succeeded' | 'canceled' | string;
  confirmation_url: string | null;
  created_at: string;
  paid_at: string | null;
  reported_at?: string | null;
}

export interface Pass {
  id: string;
  kind: QuoteKind;
  frequency: number;
  months: string[];
  subtotal: number;
  savings: number;
  price: number;
  status: 'pending' | 'paid' | 'cancelled' | string;
  created_at: string;
  paid_at: string | null;
  quote: Quote | null;
  payments?: Payment[];
}

export interface PaymentStart {
  pass_id: string;
  payment: Payment;
  quote: Quote;
}

export interface TransferDetails {
  phone: string;
  banks: string;
  recipient: string;
}

// MARK: Chat

export interface RemotePhoto {
  id: string;
  path: string;
  aspect_ratio: number;
}

export interface RemoteFile {
  id: string;
  name: string;
  size: number;
  path: string;
}

export interface Topic {
  kind: 'training' | 'payment';
  detail: string;
}

export interface ReplyRef {
  id: string;
  from_player: boolean;
  text: string;
}

export interface Message {
  id: string;
  player_id: string;
  from_player: boolean;
  text: string;
  topic: Topic | null;
  reply_to: ReplyRef | null;
  photos: RemotePhoto[];
  files: RemoteFile[];
  created_at: string;
  edited_at: string | null;
}

/** A row as the live feed sends it: every column, including the ones the API leaves out. */
export interface MessageRow extends Message {
  hidden_for_player: boolean;
  hidden_for_club: boolean;
  deleted_at: string | null;
}

export interface SupportState {
  player_read_at: string;
  club_read_at: string;
  unread: number;
}

// MARK: The club's side

export interface PlayerSummary {
  id: string;
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  avatar_path?: string | null;
}

export interface Thread {
  player: PlayerSummary;
  last: Message | null;
  last_at: string | null;
  unread: number;
}

export interface AdminPlayerGroup {
  id: string;
  title: string;
  weekday: number;
  starts_at: string;
  joined_on?: string;
}

export interface AdminPlayer {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  avatar_path: string | null;
  role: string;
  created_at: string;
  groups: AdminPlayerGroup[];
  paid_until: string | null;
  pending_payment: boolean;
  level?: string | null;
}

export interface Applicant {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  level: string | null;
  created_at: string;
  /** Since when the player waits for a group: signing up, or leaving the last one. */
  waiting_since?: string | null;
}

export interface TrialRequest {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  for_whom: 'adult' | 'child' | string;
  child_age: number | null;
  level: string | null;
  base: string | null;
  preferred: string | null;
  comment: string | null;
  status: 'new' | 'contacted' | 'booked' | 'declined' | string;
  status_at: string | null;
}

export interface Group {
  id: string;
  title: string;
  court_id: string;
  weekday: number;
  starts_at: string;
  duration_minutes: number;
  capacity: number;
  coach_name: string;
  members?: number;
}

export interface Catalog {
  courts: Court[];
  groups: Group[];
}

export interface AdminSession {
  id: string;
  starts_at: string;
  duration_minutes: number;
  group: { id: string; title: string; capacity: number; coach_name: string };
  court: Court;
  club_cancelled: boolean;
  cancel_note: string | null;
  replacement_ids: string[];
  load: number;
  roster_size?: number;
}

export interface RosterPerson {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  status: AttendanceStatus | null;
}

export interface Roster {
  members: RosterPerson[];
  guests: RosterPerson[];
}

export interface AdminPayment extends Payment {
  player: PlayerSummary;
  pass: Pass;
}

export interface AdminPlayerDetail {
  profile: Profile;
  schedule: Schedule;
  groups: AdminPlayerGroup[];
  passes: Pass[];
  payments: Payment[];
}

export interface GroupMember {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  joined_on: string;
  level?: string | null;
}

/** `tennis_admin_group` answers the group with its members' list in place of the count. */
export type GroupDetail = Omit<Group, 'members'> & { members: GroupMember[]; upcoming: number };

export interface ClosedGroups {
  removed: number;
  called_off: number;
}

export function fullName(person: { first_name?: string; last_name?: string; email?: string }, fallback = 'Без имени'): string {
  const name = [person.first_name, person.last_name].map((s) => (s ?? '').trim()).filter(Boolean).join(' ');
  return name || person.email || fallback;
}
