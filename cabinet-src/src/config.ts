/** The club's server: the project itself, and a relay for networks that cannot reach it. */
export const PROJECT_ORIGIN = 'https://xnxhlfuncxyzdfdmqlkb.supabase.co';

/**
 * The club's relay (api.tennis-id.ru): the project's API — sign-in, data, files and functions, not the live feed —
 * for networks that cannot reach the project. Live since 4 December 2026; `RELAY_LIVE` takes it out of the list.
 */
const RELAY_ORIGIN = 'https://api.tennis-id.ru';
const RELAY_LIVE = true;

/**
 * Where the server is tried, in order. The first one that answers wins and is remembered for the next visit, as in
 * the app (`TennisBackend.swift`). The project goes first here, unlike in the app: in a browser its live feed keeps
 * the chat instant. It is asked first on every visit, so a remembered relay never outlives a project that answers;
 * a network that cannot reach the project waits `ORIGIN_TIMEOUT_MS` for it on load.
 */
export const API_ORIGINS: readonly string[] = RELAY_LIVE ? [PROJECT_ORIGIN, RELAY_ORIGIN] : [PROJECT_ORIGIN];

/** The project's public («publishable») key: safe in the browser, every call is checked by the server. */
export const PUBLISHABLE_KEY = 'sb_publishable_Ij5UIKkrMHbdPOZeSo6gqw_2XkYypC_';

/** The private bucket with the chat's photos and files, one folder per player. */
export const SUPPORT_BUCKET = 'tennis-support';

/** How long a health check may take before the next address is tried. */
export const ORIGIN_TIMEOUT_MS = 3000;

/** The chat asks the server this often when there is no live feed (through the relay, or when the feed is down). */
export const CHAT_POLL_MS = 5000;

/** The public half of the club's Web Push key (VAPID); the private half is a secret of the `tennis-web-push` function. */
export const VAPID_PUBLIC_KEY = 'BJmGpRJWrpYD1a8-MutlTm_iWaEjo40KXaMSwIvMmXLMxaoU6OQDbC4y0_e63dqVrqy0hXgTlH_9owQtaVAzrm4';
