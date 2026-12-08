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
  // A confirmation counts once the sheet has come to rest (see the double-tap test below): one click then is enough.
  await settled(page);
  await sheet.getByRole('button', { name: 'Подтвердить отмену' }).click();
  await expect(page.locator('.toast')).toContainText('Запись отменена');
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

/** Until the sheet's entrance has finished. */
async function settled(page: import('@playwright/test').Page) {
  await page.locator('.sheet').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

test('a double tap on «Отменить запись» does not also confirm it; a deliberate tap does, the first time', async ({ page }) => {
  await openCabinet(page, 'schedule');
  // The taps go in from the page's own script, so the button must be there first: under load the schedule was not
  // drawn yet, the first tap found nothing and no sheet opened (1 run in 60, 7 Dec 2026).
  await expect(page.getByRole('button', { name: 'Отменить запись' })).toBeVisible();
  // Both taps of a double tap, 60 ms apart: the second lands on the sheet's button while it slides in. A busy machine
  // can take longer than that to draw the sheet: the second tap then comes on the first frame the button is there,
  // which is still the start of its slide.
  const second = await page.evaluate(async () => {
    const start = performance.now();
    [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Отменить запись')?.click();
    const find = () => [...document.querySelectorAll<HTMLButtonElement>('.sheet button')].find((b) => b.textContent?.includes('Подтвердить отмену'));
    while (!find() && performance.now() - start < 3000) await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => setTimeout(r, Math.max(0, 60 - (performance.now() - start))));
    const confirm = find();
    confirm?.click();
    return !!confirm;
  });
  expect(second).toBe(true);
  const sheet = page.getByRole('dialog');
  await settled(page);
  await expect(sheet.getByRole('button', { name: 'Подтвердить отмену' })).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  // A person who reads the button and taps it: it works on that tap.
  await sheet.getByRole('button', { name: 'Подтвердить отмену' }).click();
  await expect(page.locator('.toast')).toContainText('Запись отменена');
});

test('with reduced motion the sheet is there at once, and so is its button', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openCabinet(page, 'schedule');
  await page.getByRole('button', { name: 'Отменить запись' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Подтвердить отмену' })).toBeVisible();
  // A human reaction: a quarter of a second to see the button. Nothing else to wait for.
  await page.waitForTimeout(260);
  await sheet.getByRole('button', { name: 'Подтвердить отмену' }).click();
  await expect(page.locator('.toast')).toContainText('Запись отменена');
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
  // Each day of the month says its whole date and is a button of the month's group: a grid without rows and cells
  // was empty to Safari's VoiceOver on a real iPhone.
  await expect(calendar.getByRole('group', { name: /^Декабрь 2026$/ })).toBeVisible();
  await expect(calendar.getByRole('button', { name: '5\u00a0декабря, суббота, сегодня' })).toBeVisible();
  await expect(calendar.getByRole('button', { name: '22\u00a0декабря, вторник' })).toBeVisible();
  await expect(calendar.getByRole('grid')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
});

test('a day tapped the moment the schedule shows is chosen, not taken for the end of a swipe', async ({ page }) => {
  // The page's clock held at its first tenth of a second: the tap lands within the time a swipe's end keeps taps away
  // from the days, as a quick tap does on a page just opened.
  await page.addInitScript(() => (performance.now = () => 100));
  await openCabinet(page, 'schedule');
  const wednesday = page.getByRole('tab', { name: /^Среда, 9\sдекабря/ });
  await expect(wednesday).toBeVisible();
  await wednesday.click();
  await expect(wednesday).toHaveAttribute('aria-selected', 'true');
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

test('a message deleted for everyone takes its photo and file out of the storage', async ({ page, isMobile }) => {
  await openCabinet(page, isMobile ? 'chat/support' : 'chat');
  const inputs = page.locator('.composer input[type=file]');
  await inputs.first().setInputFiles(PHOTO);
  await inputs.last().setInputFiles(DOC);
  await page.getByRole('button', { name: 'Отправить' }).click();
  const sent = page.locator('[data-msg]').last();
  await expect(sent).toContainText('doc.pdf');
  const id = await sent.getAttribute('data-msg');
  // What the club's storage holds for this message (the demo keeps it the way the server does).
  const stored = () =>
    page.evaluate(async (folder) => {
      const response = await fetch('https://api.tennis-id.ru/storage/v1/object/list/tennis-support', {
        method: 'POST',
        body: JSON.stringify({ prefix: folder, limit: 100, offset: 0 }),
      });
      return ((await response.json()) as { name: string }[]).length;
    }, `00000000-0000-4000-8000-000000000001/${id}`);
  await expect.poll(stored).toBe(2);

  await sent.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Удалить у всех' }).click();
  await expect(page.locator(`[data-msg="${id}"]`)).toHaveCount(0);
  await expect.poll(stored).toBe(0);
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

test('the profile photo: a new one takes the old one\'s place in the storage, «Удалить фотографию» leaves none', async ({ page }) => {
  await openCabinet(page, 'settings');
  // What the club's storage holds in the player's folder (the demo keeps it the way the server does).
  const photos = () =>
    page.evaluate(async () => {
      const response = await fetch('https://api.tennis-id.ru/storage/v1/object/list/tennis-support', {
        method: 'POST',
        body: JSON.stringify({ prefix: '00000000-0000-4000-8000-000000000001', limit: 100, offset: 0 }),
      });
      return ((await response.json()) as { name: string }[]).map((entry) => entry.name).filter((name) => name.startsWith('avatar-'));
    });
  const button = page.getByRole('button', { name: 'Изменить фотографию' });
  const input = page.locator('.me input[type=file]');
  await input.setInputFiles(PHOTO);
  await expect(button).toBeEnabled();
  await expect.poll(photos).toHaveLength(1);
  await expect(button.locator('img')).toHaveCount(1);
  const first = (await photos())[0];

  await button.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Выбрать новое фото' }).click();
  await input.setInputFiles(PHOTO);
  // One photo, and not the first one: the new took its place.
  await expect.poll(async () => { const now = await photos(); return now.length === 1 && now[0] !== first; }).toBe(true);

  await button.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Удалить фотографию' }).click();
  await expect.poll(photos).toHaveLength(0);
  // The profile shows the initials again.
  await expect(button).toBeEnabled();
  await expect(button.locator('img')).toHaveCount(0);
  await expect(button).toContainText('АС');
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
