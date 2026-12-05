/** The club's server: self-hosted Supabase on Timeweb Cloud in Novosibirsk, since 5 December 2026. */
export const PROJECT_ORIGIN = 'https://api.tennis-id.ru';

/**
 * Where the server is tried, in order; the first one that answers wins and is remembered for the next visit, as in
 * the app (`TennisBackend.swift`). One address now: the server is in Russia, so no relay is needed.
 */
export const API_ORIGINS: readonly string[] = [PROJECT_ORIGIN];

/** The project's public («publishable») key: safe in the browser, every call is checked by the server. */
export const PUBLISHABLE_KEY = 'sb_publishable_tQtzV7H6xImM5X2XhfqcJQ_yLnby7Xm';

/** The private bucket with the chat's photos and files, one folder per player. */
export const SUPPORT_BUCKET = 'tennis-support';

/** How long a health check may take before the next address is tried. */
export const ORIGIN_TIMEOUT_MS = 3000;

/** The chat asks the server this often when there is no live feed (when the feed is down). */
export const CHAT_POLL_MS = 5000;

/** The public half of the club's Web Push key (VAPID); the private half is in the server's .env (VAPID_PRIVATE_KEY). */
export const VAPID_PUBLIC_KEY = 'BMmexiIna8olJ4pLAl3xC3HDJrKOO2W0d9Z5W4MqcmVee4pv3kAmBJuVKNhhPcxgh-9CbNtgsqY22WcCoB7DSLM';
