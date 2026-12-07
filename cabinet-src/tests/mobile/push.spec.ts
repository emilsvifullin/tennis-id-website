import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, openCabinet, test } from '../cabinet/fixtures';

/**
 * Web Push in the settings, every state of the switch. There is no push service here: the browser's side
 * (Notification, PushManager, the service worker's registration) is a stand-in put into the page, and the club's
 * server is the demo; what is checked is what the cabinet asks of them and what it shows.
 */

interface PushMock {
  /** What the browser has: everything, no Push API at all (a tab on an iPhone), or no service worker that comes up. */
  support?: 'full' | 'none' | 'no-worker';
  permission?: NotificationPermission;
  /** What the person answers when asked. */
  answer?: NotificationPermission;
  /** Installed on the home screen. */
  standalone?: boolean;
  /** A subscription the browser already has, made for this key (`current`) or an older one. */
  existing?: 'current' | 'old' | null;
}

async function mockPush(page: Page, mock: PushMock) {
  await page.addInitScript((m: PushMock) => {
    const log: { calls: string[]; rpc: { fn: string; body: unknown }[] } = { calls: [], rpc: [] };
    (window as unknown as { pushLog: typeof log }).pushLog = log;
    // The club's server is the demo's: what the cabinet sends it is noted on the way.
    const demoFetch = window.fetch;
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const fn = /\/rpc\/(tennis_[a-z_]+web_push)/.exec(url);
      if (fn) log.rpc.push({ fn: fn[1], body: JSON.parse(String(init?.body ?? '{}')) });
      return demoFetch.call(this, input, init);
    } as typeof fetch;
    if (m.standalone) {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query.includes('display-mode: standalone') ? ({ ...original(query), matches: true, media: query } as MediaQueryList) : original(query);
    }
    if (m.support === 'none') {
      delete (window as { PushManager?: unknown }).PushManager;
      delete (window as { Notification?: unknown }).Notification;
      return;
    }
    let permission: NotificationPermission = m.permission ?? 'default';
    class FakeNotification {
      static get permission() {
        return permission;
      }
      static async requestPermission() {
        log.calls.push('requestPermission');
        permission = m.answer ?? 'granted';
        return permission;
      }
    }
    (window as unknown as { Notification: unknown }).Notification = FakeNotification;
    (window as unknown as { PushManager: unknown }).PushManager = function PushManager() {};
    (window as unknown as { setPermission: (p: NotificationPermission) => void }).setPermission = (p) => (permission = p);
    const keyOf = (b64: string) => {
      const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
      return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer;
    };
    const subscription = (key: ArrayBuffer) => ({
      endpoint: 'https://push.example/' + Math.random().toString(36).slice(2),
      options: { applicationServerKey: key },
      toJSON() {
        return { endpoint: this.endpoint, keys: { p256dh: 'p256', auth: 'auth' } };
      },
      async unsubscribe() {
        log.calls.push('unsubscribe');
        current = null;
        return true;
      },
    });
    let current: ReturnType<typeof subscription> | null = null;
    const pushManager = {
      async getSubscription() {
        return current;
      },
      async subscribe(options: { applicationServerKey: Uint8Array }) {
        log.calls.push('subscribe');
        current = subscription(options.applicationServerKey.buffer as ArrayBuffer);
        return current;
      },
    };
    const reg = { active: {}, scope: location.href, pushManager };
    if (m.existing) {
      // A subscription the browser kept from before, made for the key given (see the tests).
      (window as unknown as { seedSubscription: (key: string) => void }).seedSubscription = (key) => (current = subscription(keyOf(key)));
    }
    let registered = m.support !== 'no-worker' && m.existing !== undefined ? reg : null;
    const container = {
      controller: null,
      ready: m.support === 'no-worker' ? new Promise(() => undefined) : Promise.resolve(reg),
      async getRegistration() {
        return registered;
      },
      async register() {
        log.calls.push('register');
        if (m.support === 'no-worker') throw new TypeError('The script has an unsupported MIME type');
        registered = reg;
        return reg;
      },
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, get: () => container });
  }, mock);
}

// The club's current key, as the cabinet has it.
const KEY = /VAPID_PUBLIC_KEY = '([^']+)'/.exec(readFileSync(resolve(import.meta.dirname, '../../src/config.ts'), 'utf8'))![1];
const row = (page: Page) => page.getByRole('switch', { name: /^Уведомления (в этом браузере|на этом устройстве)$/ });
const log = (page: Page) => page.evaluate(() => (window as unknown as { pushLog: { calls: string[]; rpc: { fn: string; body: Record<string, unknown> }[] } }).pushLog);

test.describe('Web Push in the settings', () => {
  test('off → on: asks, subscribes with the club key and saves it on the server; on → off undoes both', async ({ page }) => {
    await mockPush(page, { existing: null });
    await openCabinet(page, 'settings');
    // The built cabinet registers its worker once the page has loaded (main.tsx); the switch only asks and
    // subscribes. Waited for, so what the switch does is told apart from what the page load does.
    await expect.poll(async () => (await log(page)).calls).toEqual(['register']);
    await expect(row(page)).not.toBeChecked();
    await expect(row(page)).toBeEnabled();
    await row(page).click();
    await expect(row(page)).toBeChecked();
    await expect(page.getByText('Сообщения клуба, оплата и отмены')).toBeVisible();
    let seen = await log(page);
    expect(seen.calls).toEqual(['register', 'requestPermission', 'subscribe']);
    expect(seen.rpc.map((r) => r.fn)).toEqual(['tennis_register_web_push']);
    expect(seen.rpc[0].body).toMatchObject({ p_p256dh: 'p256', p_auth: 'auth' });
    await row(page).click();
    await expect(row(page)).not.toBeChecked();
    // Greyed out while it works, then free again.
    await expect(row(page)).toBeEnabled();
    seen = await log(page);
    expect(seen.calls).toContain('unsubscribe');
    expect(seen.rpc.map((r) => r.fn)).toEqual(['tennis_register_web_push', 'tennis_unregister_web_push']);
  });

  test('asked and refused: the switch gives way to how to allow it', async ({ page }) => {
    await mockPush(page, { existing: null, answer: 'denied' });
    await openCabinet(page, 'settings');
    await row(page).click();
    await expect(page.getByText('Уведомления выключены')).toBeVisible();
    await expect(page.getByText('Разрешите уведомления для этого сайта в настройках браузера.')).toBeVisible();
    expect((await log(page)).rpc).toEqual([]);
  });

  test('asked and dismissed: the switch stays off and can be tried again', async ({ page }) => {
    await mockPush(page, { existing: null, answer: 'default' });
    await openCabinet(page, 'settings');
    await row(page).click();
    await expect(row(page)).not.toBeChecked();
    await expect(row(page)).toBeEnabled();
  });

  test('no service worker comes up: the switch does not hang greyed out, the person is told', async ({ page }) => {
    await mockPush(page, { support: 'no-worker' });
    await openCabinet(page, 'settings');
    await row(page).click();
    const box = page.getByRole('alertdialog').or(page.getByRole('dialog'));
    await expect(box).toContainText('Не удалось включить уведомления', { timeout: 15_000 });
    await box.getByRole('button', { name: 'OK' }).click();
    await expect(row(page)).not.toBeChecked();
    await expect(row(page)).toBeEnabled();
  });

  test('a subscription already in the browser is shown on and handed to the account', async ({ page }) => {
    await mockPush(page, { existing: 'current', permission: 'granted' });
    await page.addInitScript((key) => (window as unknown as { seedSubscription: (k: string) => void }).seedSubscription(key), KEY);
    await openCabinet(page, 'settings');
    await expect(row(page)).toBeChecked();
    expect((await log(page)).rpc.map((r) => r.fn)).toContain('tennis_register_web_push');
  });

  test('a subscription made for the old key is dropped and made again', async ({ page }) => {
    await mockPush(page, { existing: 'old', permission: 'granted' });
    await page.addInitScript(() => (window as unknown as { seedSubscription: (k: string) => void }).seedSubscription('AAAA'));
    await openCabinet(page, 'settings');
    await expect(row(page)).toBeChecked();
    const seen = await log(page);
    expect(seen.calls).toEqual(expect.arrayContaining(['unsubscribe', 'subscribe']));
  });

  test('allowed in the system settings while away: the switch follows when the cabinet comes back', async ({ page }) => {
    await mockPush(page, { existing: null, permission: 'denied' });
    await openCabinet(page, 'settings');
    await expect(page.getByText('Уведомления выключены')).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { setPermission: (p: string) => void }).setPermission('default');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(row(page)).toBeEnabled();
    await expect(row(page)).not.toBeChecked();
  });

  test('a tab on an iPhone or iPad: why there is no switch', async ({ page, isMobile, browserName }) => {
    test.skip(!(isMobile && browserName === 'webkit'), 'iPhone and iPad only');
    await mockPush(page, { support: 'none' });
    await openCabinet(page, 'settings');
    await expect(page.getByText('На iPhone и iPad уведомления приходят, когда кабинет установлен на экран «Домой».')).toBeVisible();
    await expect(row(page)).toHaveCount(0);
    // The club's switches wait for that too.
    await expect(page.getByRole('switch', { name: 'Сообщения клуба' })).toHaveCount(0);
  });

  test('installed on an iPhone and refused: the way to the system settings', async ({ page, isMobile, browserName }) => {
    test.skip(!(isMobile && browserName === 'webkit'), 'iPhone and iPad only');
    await mockPush(page, { existing: null, permission: 'denied', standalone: true });
    await openCabinet(page, 'settings');
    await expect(page.getByText('Разрешите уведомления в Настройках: «Уведомления» → «Tennis ID».')).toBeVisible();
  });

  test('installed: the switch is the device’s, not a browser’s', async ({ page }) => {
    await mockPush(page, { existing: null, standalone: true });
    await openCabinet(page, 'settings');
    await expect(page.getByRole('switch', { name: 'Уведомления на этом устройстве' })).toBeVisible();
    await expect(page.getByText('Уведомления в этом браузере')).toHaveCount(0);
  });

  test('the club: its switches wait for the browser switch, then save with the subscription', async ({ page }) => {
    await mockPush(page, { existing: null });
    await openCabinet(page, 'settings/notifications', 'admin');
    const messages = page.getByRole('switch', { name: 'Сообщения игроков' });
    await expect(messages).toBeDisabled();
    await row(page).click();
    await expect(row(page)).toBeChecked();
    await expect(messages).toBeEnabled();
    await messages.click();
    await expect(messages).not.toBeChecked();
    const saved = (await log(page)).rpc.filter((r) => r.fn === 'tennis_register_web_push');
    expect(saved.at(-1)!.body.p_club_prefs).toMatchObject({ messages: false, payments: true });
  });
});
