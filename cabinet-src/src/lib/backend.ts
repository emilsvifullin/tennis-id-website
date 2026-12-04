import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { API_ORIGINS, ORIGIN_TIMEOUT_MS, PROJECT_ORIGIN, PUBLISHABLE_KEY, SUPPORT_BUCKET } from '../config';
import { ApiError, neverSent, timedOut, toApiError } from './errors';
import { storage } from './storage';

/**
 * The one connection to the club's server: sign-in, data, the chat's live feed and its files.
 *
 * The server is reached through the first address in `API_ORIGINS` that answers; the one that answered is kept
 * for the next visit. The session is stored under one key whatever the address, so switching to a relay keeps
 * the person signed in.
 */

const ORIGIN_KEY = 'tennis-api-origin';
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

function rememberedOrigin(): string {
  const saved = storage.get(ORIGIN_KEY);
  return saved && API_ORIGINS.includes(saved) ? saved : API_ORIGINS[0];
}

/** Every request gives up after a while: a hanging network reads as «no connection», not as a spinner forever. */
const timedFetch: typeof fetch = (input, init) => {
  if (init?.signal) return fetch(input, init);
  return fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
};

function makeClient(origin: string): SupabaseClient {
  return createClient(origin, PUBLISHABLE_KEY, {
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
}

let origin = rememberedOrigin();
let client = makeClient(origin);
const clientListeners = new Set<(client: SupabaseClient) => void>();

export const backend = {
  get client(): SupabaseClient {
    return client;
  },
  get origin(): string {
    return origin;
  },
  /** The live feed answers only at the project's own address: through the relay the chat asks the server instead. */
  get hasLiveFeed(): boolean {
    return origin === PROJECT_ORIGIN;
  },
  /** Called when the connection moves to another address: listeners re-subscribe their live feeds. */
  onClientChange(listener: (client: SupabaseClient) => void): () => void {
    clientListeners.add(listener);
    return () => clientListeners.delete(listener);
  },
};

/** Whether the address answers the health check in time, whatever the answer says. */
async function answers(candidate: string): Promise<boolean> {
  try {
    const response = await fetch(`${candidate}/auth/v1/health`, {
      headers: { apikey: PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
      cache: 'no-store',
    });
    return response.status > 0;
  } catch {
    return false;
  }
}

/**
 * Finds an address that answers, always in the order of `API_ORIGINS`: the project first, the relay only when the
 * project does not answer. The remembered address is not preferred, so a relay chosen once is left as soon as the
 * project answers again. Null when none does.
 */
export async function findReachableOrigin(): Promise<string | null> {
  if (API_ORIGINS.length === 1) return origin;
  for (const candidate of API_ORIGINS) {
    if (await answers(candidate)) {
      if (candidate !== origin) {
        const old = client;
        origin = candidate;
        client = makeClient(candidate);
        void old.removeAllChannels();
        clientListeners.forEach((listener) => listener(client));
      }
      storage.set(ORIGIN_KEY, candidate);
      return candidate;
    }
  }
  return null;
}

let searching: Promise<string | null> | null = null;

/**
 * After a failed request: looks once for an address that answers, moving the connection there. True when the request
 * never left the browser and an address answered: it is worth sending once more on `backend.client`. A request that
 * ran out of time may have reached the server and is not repeated, but the search still runs, so the next attempt
 * goes to an address that answers. Failures at the same moment share one search.
 */
export async function recoverOrigin(error: unknown): Promise<boolean> {
  const retry = neverSent(error);
  if (!retry && !timedOut(error)) return false;
  searching ??= findReachableOrigin().finally(() => {
    searching = null;
  });
  const found = await searching;
  return retry && found !== null;
}

async function call(fn: string, params: Record<string, unknown>): Promise<{ data: unknown; error: unknown }> {
  try {
    return await client.rpc(fn, params);
  } catch (error) {
    return { data: null, error };
  }
}

/** Calls a `public.tennis_*` function and returns its answer, or throws an `ApiError` in the club's words. */
export async function rpc<T>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
  let result = await call(fn, params);
  if (result.error && (await recoverOrigin(result.error))) result = await call(fn, params);
  if (result.error) throw toApiError(result.error);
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

/** Signing out or deleting the account leaves nothing of the cabinet in the browser. */
export function forgetKept(): void {
  storage.keys().filter((key) => key.startsWith(KEPT_PREFIX)).forEach((key) => storage.remove(key));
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
