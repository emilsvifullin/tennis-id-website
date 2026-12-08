import { expect, openCabinet, test } from './fixtures';

/** Layers over the page: alerts, menus and sheets keep the focus inside, close on Esc and Back, give focus back. */

test('an alert opened from the profile menu keeps the focus and leaves no dead history entry', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the profile menu lives in the wide sidebar');
  await openCabinet(page, 'schedule');
  const me = page.locator('.sidebar__me');
  await me.click();
  await page.getByRole('menuitem', { name: 'Выйти' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Выйти из аккаунта?' });
  await expect(dialog).toBeVisible();
  // The menu fades out after the alert has opened: the focus must stay in the alert.
  await page.waitForTimeout(400);
  await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeFocused();
  // Tab and Shift+Tab go round inside the alert.
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Выйти' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Выйти' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  // Focus goes back to the button the menu was opened from.
  await expect(me).toBeFocused();
  // No history entry of a closed layer is left on top.
  await expect.poll(() => page.evaluate(() => (history.state as { layer?: number } | null)?.layer ?? 0)).toBe(0);
});

test('Back closes an open sheet, not the page under it', async ({ page }) => {
  await openCabinet(page, 'settings');
  await page.getByRole('button', { name: 'Почта для входа' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Изменить' }).click();
  const sheet = page.getByRole('dialog', { name: 'Новая почта' });
  await expect(sheet).toBeVisible();
  await expect(page.locator('#new-email')).toBeFocused();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeAttached();
});

test('Forward after a closed alert lands on nothing, and one Back still leaves the page', async ({ page }) => {
  await openCabinet(page, 'schedule');
  const before = page.url();
  await page.evaluate(() => { location.hash = '#/settings'; });
  await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeAttached();
  await page.getByRole('button', { name: 'Почта для входа' }).click();
  const alert = page.getByRole('alertdialog');
  await alert.getByRole('button', { name: 'Отмена' }).click();
  await expect(alert).toBeHidden();
  await expect.poll(() => page.evaluate(() => (history.state as { layer?: number } | null)?.layer ?? 0)).toBe(0);
  // Safari's Forward is lit now: the alert's entry is still the next one. Pressed, it shows nothing new and is stepped over.
  await page.goForward();
  await expect.poll(() => page.evaluate(() => (history.state as { layer?: number } | null)?.layer ?? 0)).toBe(0);
  await expect(alert).toBeHidden();
  await expect(page).toHaveURL(/#\/settings$/);
  // One Back is the schedule again, none spent on the dead entry.
  await page.goBack();
  await expect(page).toHaveURL(before);
});

test('Esc closes the sheet and the page does not stay locked', async ({ page }) => {
  await openCabinet(page, 'settings');
  await page.getByRole('button', { name: 'Почта для входа' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Изменить' }).click();
  await expect(page.getByRole('dialog', { name: 'Новая почта' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Новая почта' })).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('');
});
