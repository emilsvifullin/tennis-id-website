import { resolve } from 'node:path';
import { expect, openCabinet, test } from './fixtures';

/** The club's panel on demo data: a session's sheet, the search, trial requests, the transfer details, a group. */

test('a session opens in a sheet; Esc closes it and the focus goes back to its card', async ({ page }) => {
  await openCabinet(page, 'schedule', 'admin');
  const card = page.locator('.admin-session').first();
  await card.click();
  const sheet = page.getByRole('dialog', { name: 'Занятие' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Утренняя группа');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(card).toBeFocused();
});

test('the search finds a player by name and opens the card; the shortcut toggles it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the shortcut and the sidebar search are for a keyboard');
  await openCabinet(page, 'schedule', 'admin');
  await expect(page.locator('.admin-session').first()).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  const palette = page.getByRole('dialog');
  await expect(palette).toBeVisible();
  await page.keyboard.type('Ким');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/players\/564bf2e0-9a03-4e80-ad22-000000000003$/);
  await expect(page.getByRole('heading', { name: 'Мария Ким', level: 2 })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('');
});

test('⌘K works from the first frame the club panel shows', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the shortcut is for a keyboard');
  // The press lands the moment the panel enters the page (a mutation observer runs right after the render, before
  // the browser paints): a listener attached only after the paint would miss it.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('.admin-session')) return;
      observer.disconnect();
      const mac = /Mac/.test(navigator.platform);
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', key: 'k', metaKey: mac, ctrlKey: !mac, bubbles: true }));
    }).observe(document, { childList: true, subtree: true });
  });
  await openCabinet(page, 'schedule', 'admin');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a trial request: the status changes and stays', async ({ page }) => {
  await openCabinet(page, 'players/trials/tr1', 'admin');
  const contacted = page.getByRole('button', { name: 'Связались' });
  await contacted.click();
  await expect(contacted).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Новая' })).not.toHaveAttribute('aria-pressed', 'true');
});

test('the transfer details: a bad number is explained, Enter saves a good one', async ({ page }) => {
  await openCabinet(page, 'settings/transfer', 'admin');
  const phone = page.locator('main input[type=tel]');
  await expect(phone).toHaveValue('+7 909 943-88-88');
  await expect(phone).toHaveAttribute('autocomplete', 'off');
  const save = page.getByRole('button', { name: 'Сохранить' });
  await expect(save).toBeDisabled();
  await phone.fill('123');
  await expect(page.getByText('Проверьте номер')).toBeVisible();
  await expect(save).toBeDisabled();
  await phone.fill('+7 909 943-88-89');
  await phone.press('Enter');
  await expect(page.locator('.toast')).toContainText('Реквизиты сохранены');
  await expect(save).toBeDisabled();
});

test('a group: the edit sheet opens with its fields and closes', async ({ page }) => {
  await openCabinet(page, 'settings/groups/a1f0c2d4-0000-4000-8000-000000000001', 'admin');
  await page.getByRole('button', { name: 'Изменить' }).click();
  const sheet = page.getByRole('dialog', { name: 'Группа' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Мест: 6');
  await sheet.getByRole('button', { name: 'Закрыть' }).click();
  await expect(sheet).toBeHidden();
});

test('a conversation with a player: a reply goes out', async ({ page, isMobile }) => {
  await openCabinet(page, 'chats/564bf2e0-9a03-4e80-ad22-000000000001', 'admin');
  const box = page.locator('.composer textarea');
  await box.fill('Да, корт открыт с 9:00');
  if (isMobile) await page.getByRole('button', { name: 'Отправить' }).click();
  else await box.press('Enter');
  await expect(page.locator('[data-msg]').last()).toContainText('Да, корт открыт с 9:00');
});

test('the administrator deleting their account takes their profile photos from the storage first', async ({ page }) => {
  await openCabinet(page, 'settings', 'admin');
  const stored = () =>
    page.evaluate(async () => {
      const response = await fetch('https://api.tennis-id.ru/storage/v1/object/list/tennis-support', {
        method: 'POST',
        body: JSON.stringify({ prefix: '00000000-0000-4000-8000-000000000001', limit: 100, offset: 0 }),
      });
      return ((await response.json()) as { name: string }[]).map((entry) => entry.name);
    });
  await page.locator('.me input[type=file]').setInputFiles(resolve(import.meta.dirname, 'files/photo.png'));
  await expect.poll(stored).toHaveLength(1);
  // The same page to the end (the storage lives in it), so an empty list below means removed, not reloaded.
  await page.evaluate(() => ((window as { stay?: boolean }).stay = true));
  await page.getByRole('button', { name: 'Удалить аккаунт' }).click();
  await page.getByRole('alertdialog', { name: 'Удалить аккаунт?' }).getByRole('button', { name: 'Удалить' }).click();
  await expect(page.locator('.toast')).toContainText('Аккаунт удалён');
  expect(await page.evaluate(() => (window as { stay?: boolean }).stay)).toBe(true);
  expect(await stored()).toEqual([]);
});
