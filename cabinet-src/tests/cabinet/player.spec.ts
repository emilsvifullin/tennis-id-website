import { resolve } from 'node:path';
import { expect, openCabinet, test } from './fixtures';

/** The player's scenarios end to end on demo data: the schedule, paying, the chat, the profile. */

const PHOTO = resolve(import.meta.dirname, 'files/photo.png');
const DOC = resolve(import.meta.dirname, 'files/doc.pdf');

test('cancelling the next training with a make-up and taking it back', async ({ page }) => {
  await openCabinet(page, 'schedule');
  await page.getByRole('button', { name: 'Отменить запись' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Занятие сохраним для отработки');
  // The sheet ignores taps for its first 400 ms, so the tap that opened it can't also confirm: a click that early is
  // meant to be lost, and the test taps again until the cancellation goes through.
  await expect(async () => {
    await sheet.getByRole('button', { name: 'Подтвердить отмену' }).click({ timeout: 1_000 });
    await expect(page.locator('.toast')).toContainText('Запись отменена', { timeout: 1_000 });
  }).toPass();
  // The cancelled training opens with its make-up dates, and the card moves on to the next training.
  const makeup = page.getByRole('dialog', { name: 'Тренировка' });
  await expect(makeup).toContainText('Доступна отработка');
  await expect(makeup).toContainText('Даты отработки');
  await expect(page.getByRole('region', { name: 'Выбранная тренировка' })).toContainText('Ср, 9 декабря');
  await makeup.getByRole('button', { name: 'Вернуть запись' }).click();
  const confirm = page.getByRole('alertdialog');
  if (await confirm.count()) await confirm.getByRole('button').last().click();
  // The sheet follows its training: booked again, it offers the cancellation once more.
  await expect(makeup.getByRole('button', { name: 'Отменить запись' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(makeup).toBeHidden();
});

test('the week bar: the next and previous week, «Сегодня», the calendar', async ({ page }) => {
  await openCabinet(page, 'schedule');
  // A day says its weekday and date to a screen reader, not the midnight it starts at.
  await expect(page.getByRole('tab', { name: 'Понедельник, 7\u00a0декабря, тренировка в 19:00, следующая' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /00:00/ })).toHaveCount(0);
  const range = page.locator('.weekbar__range');
  const first = await range.getAttribute('aria-label');
  await page.getByRole('button', { name: 'Следующая неделя' }).click();
  await expect(range).not.toHaveAttribute('aria-label', first ?? '');
  await page.getByRole('button', { name: 'Сегодня' }).click();
  await expect(page.getByRole('button', { name: 'Сегодня' })).toHaveCount(0);
  await range.click();
  const calendar = page.getByRole('dialog');
  await expect(calendar).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
});

test('renewing the membership: the bill by transfer and «Перевод отправлен»', async ({ page }) => {
  await openCabinet(page, 'membership');
  await page.getByRole('button', { name: 'Продлить' }).click();
  await expect(page).toHaveURL(/#\/pay$/);
  await expect(page.getByText('Январь · 8 занятий')).toBeVisible();
  await page.getByRole('button', { name: 'Оплатить по СБП' }).click();
  await expect(page).toHaveURL(/#\/pay\/bill$/);
  await expect(page.getByRole('heading', { name: 'Перевод по СБП' })).toBeVisible();
  await expect(page.getByText('+7 909 943-88-88')).toBeVisible();
  await page.getByRole('button', { name: 'Перевод отправлен' }).click();
  await expect(page.getByText('Перевод отмечен')).toBeVisible();
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page).toHaveURL(/#\/membership$/);
});

test('the chat: a message, a photo and a file, the draft kept', async ({ page, isMobile }) => {
  await openCabinet(page, isMobile ? 'chat/support' : 'chat');
  const box = page.locator('.composer textarea');
  await expect(box).toHaveAttribute('enterkeyhint', 'send');
  await box.fill('Проверка связи');
  if (isMobile) await page.getByRole('button', { name: 'Отправить' }).click();
  else await box.press('Enter');
  await expect(page.locator('[data-msg]').last()).toContainText('Проверка связи');
  await expect(box).toHaveValue('');

  const inputs = page.locator('.composer input[type=file]');
  await inputs.first().setInputFiles(PHOTO);
  await inputs.last().setInputFiles(DOC);
  await expect(page.locator('.attachment')).toHaveCount(2);
  await page.getByRole('button', { name: 'Удалить фото' }).click();
  await expect(page.locator('.attachment')).toHaveCount(1);
  await inputs.first().setInputFiles(PHOTO);
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.locator('[data-msg]').last()).toContainText('doc.pdf');
  await expect(page.locator('.attachment')).toHaveCount(0);

  await box.fill('Черновик');
  await page.waitForTimeout(600);
  await page.goto('about:blank');
  await openCabinet(page, isMobile ? 'chat/support' : 'chat');
  await expect(page.locator('.composer textarea')).toHaveValue('Черновик');
});

test('no more than ten photos in one message, even picked in two goes', async ({ page, isMobile }) => {
  await openCabinet(page, isMobile ? 'chat/support' : 'chat');
  const photos = page.locator('.composer input[type=file]').first();
  await photos.setInputFiles(Array.from({ length: 6 }, (_, i) => ({ name: `a${i}.png`, mimeType: 'image/png', buffer: PNG })));
  await photos.setInputFiles(Array.from({ length: 6 }, (_, i) => ({ name: `b${i}.png`, mimeType: 'image/png', buffer: PNG })));
  await expect(page.locator('.toast')).toContainText('Не больше 10 фото');
  await expect(page.locator('.attachment--photo')).toHaveCount(10);
});

test('the profile: a required name, a phone in its mask, saved', async ({ page }) => {
  await openCabinet(page, 'settings');
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  const first = page.locator('#me-first');
  await expect(first).toBeFocused();
  await first.fill('');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('alert')).toHaveText('Укажите имя и фамилию.');
  await first.fill('Аня');
  await page.locator('#me-phone').fill('');
  await page.locator('#me-phone').pressSequentially('9161234567');
  await expect(page.locator('#me-phone')).toHaveValue('+7 916 123-45-67');
  await page.locator('#me-phone').press('Enter');
  await expect(page.locator('.toast')).toContainText('Сохранено');
  await expect(page.locator('.row').filter({ hasText: 'Имя' }).first()).toContainText('Аня');
  await expect(page.locator('.row').filter({ hasText: 'Телефон для связи' })).toContainText('+7 916 123-45-67');
});

test('changing the sign-in address takes a code from each letter', async ({ page }) => {
  await openCabinet(page, 'settings');
  await page.getByRole('button', { name: 'Почта для входа' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Изменить' }).click();
  const sheet = page.getByRole('dialog', { name: 'Новая почта' });
  await page.locator('#new-email').fill('anna@example.com');
  await page.locator('#new-email').press('Enter');
  await expect(sheet.getByRole('alert')).toHaveText('Это ваша текущая почта.');
  await page.locator('#new-email').fill('anna.new@example.com');
  await page.locator('#new-email').press('Enter');
  const codes = page.getByRole('dialog', { name: 'Проверьте почту' });
  await expect(codes).toBeVisible();
  await page.locator('#email-code-current').pressSequentially('000000');
  await expect(codes.getByRole('alert')).toHaveText('Неверный код.');
  await page.locator('#email-code-current').fill('');
  await page.locator('#email-code-current').pressSequentially('111111');
  await expect(page.locator('#email-code-current')).toBeDisabled();
  await expect(page.locator('#email-code-next')).toBeFocused();
  await page.locator('#email-code-next').pressSequentially('222222');
  await expect(page.locator('.toast')).toContainText('Почта изменена');
  await expect(codes).toBeHidden();
});

test('deleting the account asks first; «Отмена» leaves it', async ({ page }) => {
  await openCabinet(page, 'settings');
  await page.getByRole('button', { name: 'Удалить аккаунт' }).click();
  const alert = page.getByRole('alertdialog', { name: 'Удалить аккаунт?' });
  await expect(alert).toContainText('Это нельзя отменить.');
  await expect(alert.getByRole('button', { name: 'Отмена' })).toBeFocused();
  await alert.getByRole('button', { name: 'Отмена' }).click();
  await expect(alert).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeVisible();
});

// A 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('a sent photo opens full screen; arrows, Esc and the focus behave', async ({ page, isMobile }) => {
  await openCabinet(page, isMobile ? 'chat/support' : 'chat');
  await page.locator('.composer input[type=file]').first().setInputFiles([PHOTO, PHOTO]);
  await expect(page.locator('.attachment--photo')).toHaveCount(2);
  await page.getByRole('button', { name: 'Отправить' }).click();
  const grid = page.locator('[data-msg]').last().locator('.photos__item').first();
  await grid.click();
  const viewer = page.getByRole('dialog', { name: 'Фото 1 из 2' });
  await expect(viewer).toBeVisible();
  // The arrows on screen are for a mouse (a finger swipes); the keys work everywhere.
  if (isMobile) await page.keyboard.press('ArrowRight');
  else await page.getByRole('button', { name: 'Следующее фото' }).click();
  await expect(page.getByRole('dialog', { name: 'Фото 2 из 2' })).toBeVisible();
  // The arrow turned off at the last photo: the focus stays in the viewer, the keys still work.
  if (!isMobile) await expect(page.getByRole('button', { name: 'Следующее фото' })).toBeDisabled();
  await expect(page.locator('.viewer img')).toHaveJSProperty('complete', true);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('dialog', { name: 'Фото 1 из 2' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Фото/ })).toBeHidden();
});
