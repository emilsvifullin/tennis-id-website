import { expect, openCabinet, test } from '../cabinet/fixtures';
import { scan } from './scan';

/** axe-core over every screen of the cabinet, its sheet and its alert (see scan.ts). */
const SCREENS: [string, string | undefined][] = [
  ['schedule', undefined],
  ['membership', undefined],
  ['pay', undefined],
  ['chat/support', undefined],
  ['settings', undefined],
  ['schedule', 'admin'],
  ['players', 'admin'],
  ['players/all', 'admin'],
  ['players/waiting', 'admin'],
  ['players/payments', 'admin'],
  ['players/trials', 'admin'],
  ['players/trials/tr1', 'admin'],
  ['players/564bf2e0-9a03-4e80-ad22-000000000001', 'admin'],
  ['chats', 'admin'],
  ['chats/564bf2e0-9a03-4e80-ad22-000000000001', 'admin'],
  ['settings', 'admin'],
  ['settings/groups', 'admin'],
  ['settings/transfer', 'admin'],
  ['settings/payments', 'admin'],
  ['settings/notifications', 'admin'],
  ['', 'signin'],
  ['', 'admin-code'],
  ['', 'admin-letter'],
  ['settings', 'admin-mail'],
  ['settings/authenticator', 'admin-mail'],
];

for (const [route, demo] of SCREENS) {
  test(`cabinet ${demo ?? 'player'} ${route || 'start'}`, async ({ page }) => {
    await openCabinet(page, route, demo);
    await expect(page.locator('h1').first()).toBeAttached();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    expect(await scan(page)).toEqual([]);
  });
}

test('cabinet: the training sheet and the confirmation over it', async ({ page }) => {
  await openCabinet(page, 'schedule');
  await page.getByRole('button', { name: 'Отменить запись' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('.sheet').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  expect(await scan(page)).toEqual([]);
});

test('cabinet: an alert dialog', async ({ page }) => {
  await openCabinet(page, 'settings');
  await page.getByRole('button', { name: 'Удалить аккаунт' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  expect(await scan(page)).toEqual([]);
});
