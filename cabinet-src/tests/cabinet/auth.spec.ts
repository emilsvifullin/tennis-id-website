import { expect, openCabinet, test } from './fixtures';

/**
 * Signing in, registering, the code from the letter, the name, recovering the password and the administrator's second
 * step, on the demo's auth server (scripts/cabinet-demo.js): password «wrong» is wrong, an address with «new» is
 * unknown, code 000000 is wrong, any other code is right.
 */

test('sign-in: empty and malformed fields, wrong password, unknown address, then the cabinet', async ({ page, isMobile }) => {
  await openCabinet(page, '', 'signin');
  const email = page.locator('#auth-email');
  const password = page.locator('input[type=password]');
  // On a computer the address takes the focus; a phone keeps its keyboard down until a field is tapped.
  if (isMobile) await expect(email).not.toBeFocused();
  else await expect(email).toBeFocused();
  await expect(email).toHaveAttribute('autocomplete', 'username');
  await expect(email).toHaveAttribute('inputmode', 'email');
  await expect(password).toHaveAttribute('autocomplete', 'current-password');

  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('alert')).toHaveText('Введите адрес электронной почты.');
  await expect(email).toHaveAttribute('aria-invalid', 'true');

  await email.fill('bad');
  await password.fill('x');
  await password.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Проверьте адрес электронной почты.');

  await email.fill('anna@example.com');
  await password.fill('wrong');
  await password.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Неверный пароль.');
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  // Typing again takes the error away.
  await password.fill('secret123');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(password).not.toHaveAttribute('aria-invalid', 'true');

  await email.fill('new@example.com');
  await password.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Аккаунт с такой почтой не найден.');

  await email.fill('anna@example.com');
  await password.press('Enter');
  await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible();
});

test('registration: the code from the letter, a wrong code, then the name and the cabinet', async ({ page }) => {
  await openCabinet(page, '', 'signin');
  await page.getByText('Создайте его').click();
  await expect(page.getByRole('heading', { name: 'Регистрация' })).toBeVisible();
  await expect(page.locator('input[type=password]')).toHaveAttribute('autocomplete', 'new-password');
  await page.locator('#auth-email').fill('newbie@example.com');
  await page.locator('input[type=password]').fill('secret123');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();

  await expect(page.getByRole('heading', { name: 'Проверьте почту' })).toBeVisible();
  const code = page.locator('#auth-code');
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(code).toHaveAttribute('inputmode', 'numeric');
  await expect(page.getByRole('button', { name: /Отправить повторно через 0:5\d/ })).toBeDisabled();
  // Letters and spaces do not go in; six digits go at once.
  await code.pressSequentially('00a 0000');
  await expect(page.getByRole('alert')).toHaveText('Неверный код.');
  await code.fill('');
  await code.pressSequentially('123456');

  await expect(page.getByRole('heading', { name: 'Как вас зовут?' })).toBeVisible();
  await expect(page.locator('#name-first')).toBeFocused();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.locator('#name-first').fill('Пётр');
  await page.locator('#name-last').fill('Иванов');
  const phone = page.locator('#name-phone');
  await phone.pressSequentially('89001234567');
  await expect(phone).toHaveValue('+7 900 123-45-67');
  await phone.press('Enter');
  await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible();
  await expect(page.locator('.toast')).toContainText('Аккаунт успешно создан.');
});

test('password recovery asks for a known address and comes back', async ({ page, isMobile }) => {
  await openCabinet(page, '', 'signin');
  await page.getByText('Забыли пароль?').click();
  await expect(page.getByRole('heading', { name: 'Восстановление пароля' })).toBeVisible();
  if (!isMobile) await expect(page.locator('#recovery-email')).toBeFocused();
  await page.locator('#recovery-email').fill('new@example.com');
  await page.locator('#recovery-email').press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Аккаунт с такой почтой не найден.');
  await page.locator('#recovery-email').fill('anna@example.com');
  await page.locator('#recovery-email').press('Enter');
  await expect(page.getByRole('heading', { name: 'Проверьте почту' })).toBeVisible();
  // Back one step at a time, the address kept.
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page.getByRole('heading', { name: 'Восстановление пароля' })).toBeVisible();
  await expect(page.locator('#recovery-email')).toHaveValue('anna@example.com');
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
});

test('second step: a wrong code is cleared for the next one, a right one opens the club panel', async ({ page }) => {
  await openCabinet(page, '', 'admin-code');
  const code = page.locator('#second-step-code');
  await expect(code).toBeFocused();
  await code.pressSequentially('000000');
  await expect(page.getByRole('alert')).toContainText('Неверный код');
  await expect(code).toHaveValue('');
  await expect(code).toBeFocused();
  await code.pressSequentially('123456');
  await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /Игроки/ }).first()).toBeAttached();
});

test('second step by letter: the address, a wrong code, a spent one, a new letter, then the panel', async ({ page }) => {
  // Every countdown the page shows: the screen's clock was read before the letter went, and it said 1:01.
  await page.addInitScript(() => {
    const shown: string[] = [];
    (window as unknown as { countdowns: string[] }).countdowns = shown;
    new MutationObserver(() => {
      for (const b of document.querySelectorAll('button')) {
        const text = b.textContent ?? '';
        if (/повторно через/.test(text) && shown.at(-1) !== text) shown.push(text);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await openCabinet(page, '', 'admin-letter');
  await expect(page.getByRole('heading', { name: 'Код подтверждения' })).toBeVisible();
  await expect(page.locator('.auth__lead')).toContainText('anna@example.com');
  const code = page.locator('#second-step-code');
  await expect(code).toBeFocused();
  // A letter has just gone: the next one only after a minute.
  const resend = page.getByRole('button', { name: /Отправить повторно через 0:5\d/ });
  await expect(resend).toBeDisabled();
  const countdowns = await page.evaluate(() => (window as unknown as { countdowns: string[] }).countdowns);
  expect(countdowns.length, 'the countdown was seen').toBeGreaterThan(0);
  expect(countdowns.filter((t) => !/через (1:00|0:[0-5]\d)$/.test(t)), 'never more than a minute').toEqual([]);
  await code.pressSequentially('000000');
  await expect(page.getByRole('alert')).toContainText('Неверный код.');
  await code.fill('');
  await code.pressSequentially('111111');
  await expect(page.getByRole('alert')).toContainText('Срок действия кода истёк');
  // A spent code: only a new letter helps, at once.
  await expect(page.getByRole('button', { name: 'Подтвердить' })).toBeDisabled();
  await page.getByRole('button', { name: 'Отправить код повторно' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Новый код отправлен.' })).toBeVisible();
  await expect(code).toHaveValue('');
  await code.pressSequentially('123456');
  await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible();
  // The step passed stays for this session across a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible();
  await expect(page.locator('#second-step-code')).toHaveCount(0);
});

test('club settings: the authenticator app on, with its QR code and key, then off again', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openCabinet(page, 'settings', 'admin-mail');
  const toggle = page.getByRole('switch', { name: 'Код из приложения-аутентификатора' });
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(page.getByRole('heading', { name: 'Код из приложения' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR-код ключа' })).toBeVisible();
  await expect(page.locator('.totp__key')).toHaveText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
  await page.getByRole('button', { name: 'Скопировать ключ' }).click();
  await expect(page.locator('.toast')).toContainText('Ключ скопирован');
  const confirm = page.getByRole('button', { name: 'Включить' });
  await confirm.scrollIntoViewIfNeeded();
  await expect(confirm).toBeInViewport();
  const code = page.locator('#authenticator-code');
  await code.pressSequentially('000000');
  await expect(page.locator('.admin-foot--warn')).toContainText('Неверный код');
  await expect(code).toHaveValue('');
  await code.pressSequentially('123456');
  await expect(page.locator('.toast').filter({ hasText: 'Код из приложения включён' })).toBeVisible();
  await expect(toggle).toBeChecked();
  // Off again: asked first; the panel stays open, the next sign-in asks for a letter's code.
  await toggle.click();
  await page.getByRole('button', { name: 'Выключить' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'Код из приложения выключен' })).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole('heading', { name: 'Код подтверждения' })).toHaveCount(0);
});

test('a saved sign-in that cannot be renewed says there is no connection within seconds', async ({ page }) => {
  await openCabinet(page, '', 'unreachable');
  await expect(page.getByRole('heading', { name: 'Нет связи' })).toBeVisible({ timeout: 9000 });
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Выйти из аккаунта' })).toBeVisible();
});

test('the server failing to answer shows «Не удалось загрузить» with a retry', async ({ page }) => {
  await openCabinet(page, '', 'down');
  await expect(page.getByRole('heading', { name: 'Не удалось загрузить' })).toBeVisible();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('heading', { name: 'Не удалось загрузить' })).toBeVisible();
});

test('a player not in a group yet sees the waiting screen', async ({ page }) => {
  await openCabinet(page, '', 'waiting');
  await expect(page.getByRole('heading', { name: 'Клуб добавит вас в группу' })).toBeVisible();
  await page.getByRole('link', { name: 'Написать в клуб' }).click();
  await expect(page.locator('.composer textarea')).toBeVisible();
});
