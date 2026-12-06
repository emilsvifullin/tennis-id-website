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
