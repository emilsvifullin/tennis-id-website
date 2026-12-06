import { signal } from '@preact/signals';
import { VAPID_PUBLIC_KEY } from '../config';
import { rpc } from './backend';
import { storage } from './storage';

/**
 * Notifications from the club while the cabinet is closed (Web Push): a message from the club, a training it called
 * off, a payment confirmed; for the club, a player's message, a transfer reported, a new player, a cancellation.
 * The browser's subscription is kept on the server for whoever is signed in; signing out takes it away and turns
 * the browser's subscription off.
 * On an iPhone a browser tab cannot receive them: the cabinet has to be on the home screen (iOS 16.4 and later).
 */

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on' | 'busy';

export const pushState = signal<PushState>('busy');

export interface ClubPrefs {
  messages: boolean;
  newPlayers: boolean;
  payments: boolean;
  cancellations: boolean;
}

export const DEFAULT_CLUB_PREFS: ClubPrefs = { messages: true, newPlayers: true, payments: true, cancellations: true };
const PREFS_KEY = 'tennis-push-club-prefs';

export function clubPrefs(): ClubPrefs {
  try {
    return { ...DEFAULT_CLUB_PREFS, ...(JSON.parse(storage.get(PREFS_KEY) ?? '{}') as Partial<ClubPrefs>) };
  } catch {
    return DEFAULT_CLUB_PREFS;
  }
}

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** An iPhone or an iPad (an iPad asks for pages as a Mac, but has a touch screen). */
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  return (await navigator.serviceWorker.getRegistration('./')) ?? null;
}

function sameKey(subscription: PushSubscription): boolean {
  const key = subscription.options.applicationServerKey;
  if (!key) return true;
  const have = new Uint8Array(key);
  const want = keyBytes(VAPID_PUBLIC_KEY);
  return have.length === want.length && have.every((byte, i) => byte === want[i]);
}

/**
 * This browser's subscription, if it was made for the club's current Web Push key. One made for an older key (the
 * server moved to Timeweb with a new key on 5 December 2026) can no longer be reached: it is dropped and, when
 * `renew` and the permission allow, made again for the current key; otherwise the player turns notifications on again.
 */
async function currentSubscription(reg: ServiceWorkerRegistration, renew: boolean): Promise<PushSubscription | null> {
  const subscription = await reg.pushManager.getSubscription();
  if (!subscription || sameKey(subscription)) return subscription;
  await subscription.unsubscribe().catch(() => undefined);
  if (!renew || Notification.permission !== 'granted') return null;
  return reg.pushManager
    .subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) })
    .catch(() => null);
}

async function save(subscription: PushSubscription, prefs: ClubPrefs | null): Promise<void> {
  const json = subscription.toJSON();
  await rpc('tennis_register_web_push', {
    p_endpoint: subscription.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_club_prefs: prefs ?? {},
  });
}

/** The permission as last seen, and whose cabinet asked: see `followPermission`. */
let seenPermission: NotificationPermission | null = null;
let following: boolean | null = null;

/**
 * Notifications allowed or forbidden in the system's settings while the cabinet waited in the background (on an
 * iPhone: Settings → Notifications → Tennis ID): the switch shows it when the cabinet comes back to the front.
 */
function followPermission(isClub: boolean): void {
  const first = following === null;
  following = isClub;
  if (!first) return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || following === null || !supported()) return;
    if (Notification.permission !== seenPermission && pushState.value !== 'busy') void refreshPush(following);
  });
}

/** Where things stand in this browser; a subscription already there is handed to the account now signed in. */
export async function refreshPush(isClub: boolean): Promise<void> {
  followPermission(isClub);
  if (supported()) seenPermission = Notification.permission;
  if (!supported()) {
    pushState.value = isIOS() && !standalone() ? 'needs-install' : 'unsupported';
    return;
  }
  if (Notification.permission === 'denied') {
    pushState.value = 'denied';
    return;
  }
  const reg = await registration().catch(() => null);
  const subscription = reg ? await currentSubscription(reg, true).catch(() => null) : null;
  if (subscription && Notification.permission === 'granted') {
    pushState.value = 'on';
    await save(subscription, isClub ? clubPrefs() : null).catch(() => undefined);
  } else {
    pushState.value = 'off';
  }
}

/** How long turning notifications on waits for the cabinet's service worker to be ready before saying it failed. */
const WORKER_TIMEOUT_MS = 10000;

/**
 * The cabinet's service worker, ready to subscribe: registered on the page's load, or now if that has not happened
 * (or failed). Never waits for ever: `serviceWorker.ready` alone never settles when there is no worker, and the
 * switch would stay greyed out.
 */
async function readyRegistration(): Promise<ServiceWorkerRegistration> {
  const reg = (await registration()) ?? (await navigator.serviceWorker.register('./sw.js', { scope: './' }));
  if (reg.active) return reg;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('service worker not ready')), WORKER_TIMEOUT_MS)),
  ]);
}

export async function enablePush(isClub: boolean): Promise<string | null> {
  pushState.value = 'busy';
  try {
    const permission = await Notification.requestPermission();
    seenPermission = permission;
    if (permission !== 'granted') {
      pushState.value = permission === 'denied' ? 'denied' : 'off';
      return null;
    }
    const reg = await readyRegistration();
    const subscription =
      (await currentSubscription(reg, false)) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
    await save(subscription, isClub ? clubPrefs() : null);
    pushState.value = 'on';
    return null;
  } catch {
    pushState.value = 'off';
    return 'Не удалось включить уведомления. Попробуйте ещё раз.';
  }
}

export async function disablePush(): Promise<void> {
  pushState.value = 'busy';
  try {
    const subscription = await (await registration())?.pushManager.getSubscription();
    if (subscription) {
      await rpc('tennis_unregister_web_push', { p_endpoint: subscription.endpoint }).catch(() => undefined);
      await subscription.unsubscribe().catch(() => undefined);
    }
  } catch {
    /* the browser could not say: the switch is off, the next turn-on makes a fresh subscription */
  }
  pushState.value = 'off';
}

/** The club's switches live with this browser's subscription, as the app keeps them per phone. */
export async function setClubPrefs(prefs: ClubPrefs): Promise<void> {
  storage.set(PREFS_KEY, JSON.stringify(prefs));
  // Not saved now (no network): kept here, and handed over with the subscription the next time the cabinet opens.
  const subscription = await registration()
    .then((reg) => reg?.pushManager.getSubscription() ?? null)
    .catch(() => null);
  if (subscription) await save(subscription, prefs).catch(() => undefined);
}

/** How long signing out waits for the server to forget this browser: a slow network does not hold it up. */
const FORGET_TIMEOUT_MS = 3000;

/**
 * Signing out: this browser stops hearing about the account. The server is told while the session can still
 * authorize it (at most a few seconds), then the browser's own subscription is turned off (privacy policy, 14.3).
 */
export async function forgetPush(): Promise<void> {
  pushState.value = 'busy';
  if (!supported()) return;
  const subscription = await registration()
    .then((reg) => reg?.pushManager.getSubscription() ?? null)
    .catch(() => null);
  if (!subscription) return;
  await Promise.race([
    rpc('tennis_unregister_web_push', { p_endpoint: subscription.endpoint }).catch(() => undefined),
    new Promise((resolve) => window.setTimeout(resolve, FORGET_TIMEOUT_MS)),
  ]);
  await subscription.unsubscribe().catch(() => undefined);
}
