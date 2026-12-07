import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { API_ORIGIN, PUBLISHABLE_KEY, SUPPORT_BUCKET } from '../config';
import { ApiError, toApiError } from './errors';
import { storage } from './storage';

/** The one connection to the club's server: sign-in, data, the chat's live feed and its files. */

const AUTH_STORAGE_KEY = 'tennis-id-auth';

/** Whether this browser kept a sign-in: decides, before the session is checked, which screen to fetch first. */
export function hasStoredSession(): boolean {
  try {
    return !!localStorage.getItem(AUTH_STORAGE_KEY);
  } catch {
    return false;
  }
}
const REQUEST_TIMEOUT_MS = 20000;

/** Every request gives up after a while: a hanging network reads as «no connection», not as a spinner forever. */
const timedFetch: typeof fetch = (input, init) => {
  if (init?.signal) return fetch(input, init);
  return fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
};

const client: SupabaseClient = createClient(API_ORIGIN, PUBLISHABLE_KEY, {
  auth: {
    storageKey: AUTH_STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
  global: { fetch: timedFetch },
  realtime: { params: { eventsPerSecond: 10 } },
});

export const backend = { client };

/**
 * Looks at a refusal before it is shown: a promise when the refusal is to be settled first (the club's call refused
 * before the second step of sign-in), true when the call may then be made again.
 */
type Gate = (failure: ApiError) => Promise<boolean> | null;
let gate: Gate | null = null;

export function setGate(next: Gate | null): void {
  gate = next;
}

/** Calls a `public.tennis_*` function and returns its answer, or throws an `ApiError` in the club's words. */
export async function rpc<T>(fn: string, params: Record<string, unknown> = {}, again = true): Promise<T> {
  let result: { data: unknown; error: unknown };
  try {
    result = await client.rpc(fn, params);
  } catch (error) {
    result = { data: null, error };
  }
  if (result.error) {
    const failure = toApiError(result.error);
    const settled = again ? gate?.(failure) : null;
    if (settled && (await settled)) return rpc<T>(fn, params, false);
    throw failure;
  }
  if (KEPT.has(fn)) keep(fn, result.data);
  return result.data as T;
}

// MARK: The last answers, kept in the browser

/** What the player's cabinet is drawn from: shown at once on the next visit, even offline, then refreshed. */
const KEPT = new Set(['tennis_me', 'tennis_schedule', 'tennis_my_passes']);
const KEPT_PREFIX = 'tennis-kept:';

let keptUser: string | null = null;

/** Whose answers are kept: set when a session starts, cleared when it ends. */
export function setKeptUser(user: string | null): void {
  keptUser = user;
}

function keep(fn: string, data: unknown): void {
  if (!keptUser) return;
  storage.set(`${KEPT_PREFIX}${keptUser}:${fn}`, JSON.stringify({ at: Date.now(), data }));
}

export function kept<T>(fn: string): T | null {
  if (!keptUser) return null;
  const raw = storage.get(`${KEPT_PREFIX}${keptUser}:${fn}`);
  if (!raw) return null;
  try {
    return (JSON.parse(raw) as { data: T }).data;
  } catch {
    return null;
  }
}

/** When an answer was kept. */
export function keptTime(fn: string): number | null {
  if (!keptUser) return null;
  const raw = storage.get(`${KEPT_PREFIX}${keptUser}:${fn}`);
  try {
    return raw ? (JSON.parse(raw) as { at: number }).at : null;
  } catch {
    return null;
  }
}

/**
 * What the cabinet keeps in the browser besides the sign-in: the last answers, the chat's drafts, the club's
 * notification switches and which cabinet was shown last (the address the server was last reached at, from before
 * there was one address). Signing out or deleting the account removes them all (privacy policy, 14.3).
 */
const PERSONAL_PREFIXES = [KEPT_PREFIX, 'tennis-chat-draft:'];
const PERSONAL_KEYS = ['tennis-push-club-prefs', 'tennis-last-cabinet', 'tennis-api-origin'];

/** Signing out or deleting the account leaves nothing of the cabinet in the browser. */
export function forgetKept(): void {
  storage
    .keys()
    .filter((key) => PERSONAL_KEYS.includes(key) || PERSONAL_PREFIXES.some((prefix) => key.startsWith(prefix)))
    .forEach((key) => storage.remove(key));
}

// MARK: Files of the chat

export async function upload(path: string, file: Blob, contentType: string): Promise<void> {
  const { error } = await client.storage.from(SUPPORT_BUCKET).upload(path, file, { contentType, upsert: false });
  if (error && !/exists|Duplicate/i.test(error.message)) throw toApiError(error);
}

const signedCache = new Map<string, { url: string; until: number }>();

/** A short-lived link to a private file, kept for a while so a long chat does not ask for each one again. */
export async function signedUrl(path: string): Promise<string> {
  const cached = signedCache.get(path);
  if (cached && cached.until > Date.now()) return cached.url;
  const { data, error } = await client.storage.from(SUPPORT_BUCKET).createSignedUrl(path, 3600);
  if (error || !data) throw toApiError(error ?? new ApiError('unknown', 'Файл недоступен.'));
  signedCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

export async function download(path: string): Promise<Blob> {
  const { data, error } = await client.storage.from(SUPPORT_BUCKET).download(path);
  if (error || !data) throw toApiError(error ?? new ApiError('unknown', 'Файл недоступен.'));
  return data;
}

/**
 * The account's profile photos other than `keep` (`<account>/avatar-*.jpg`): a new photo or «Удалить фотографию»
 * leaves no earlier one in the club's storage. Each change sweeps them all, so one left by a failed attempt goes the
 * next time, and deleting the account takes the whole folder anyway.
 */
export async function removeOldAvatars(account: string, keep: string | null): Promise<void> {
  const bucket = client.storage.from(SUPPORT_BUCKET);
  const { data, error } = await bucket.list(account, { limit: 1000, search: 'avatar-' });
  if (error) throw toApiError(error);
  const old = (data ?? []).filter((entry) => entry.id !== null && entry.name.startsWith('avatar-')).map((entry) => `${account}/${entry.name}`).filter((path) => path !== keep);
  if (!old.length) return;
  const removed = await bucket.remove(old);
  if (removed.error) throw toApiError(removed.error);
}

/**
 * Files of chat messages deleted for everyone: the message keeps no reference to them, so they would stay in the
 * club's storage for nobody. Called after the server has cleared the messages.
 */
export async function removeFiles(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const removed = await client.storage.from(SUPPORT_BUCKET).remove(paths);
  if (removed.error) throw toApiError(removed.error);
}

/**
 * Every file under a player's folder (`<player>/<message>/<file>`, avatars at the top): deleting the account takes
 * them away first. The player removes their own; the club, a player's whose account it deletes. Throws when the
 * storage refuses, so the account is not deleted with its files left behind.
 */
export async function removeFolder(root: string): Promise<void> {
  const bucket = client.storage.from(SUPPORT_BUCKET);
  const list = async (prefix: string) => {
    const all: { name: string; id: string | null }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucket.list(prefix, { limit: 1000, offset });
      if (error) throw toApiError(error);
      all.push(...(data ?? []));
      if (!data || data.length < 1000) return all;
    }
  };
  const paths: string[] = [];
  for (const entry of await list(root)) {
    if (entry.id === null) (await list(`${root}/${entry.name}`)).forEach((file) => paths.push(`${root}/${entry.name}/${file.name}`));
    else paths.push(`${root}/${entry.name}`);
  }
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await bucket.remove(paths.slice(i, i + 100));
    if (error) throw toApiError(error);
  }
}
