import { CONFIG, allowConsoleErrors, expect, fillValid, mockTrial, openSite, test } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * The trial request form: validation, the phone mask, the custom drop-downs over real <select>s, sending (the RPC is
 * answered by page.route, never by api.tennis-id.ru) and every answer the server can give.
 */
const phone = (page: Page) => page.locator('#f-phone');
const submit = (page: Page) => page.locator('#f-submit');
const errorOf = (page: Page, key: string) => page.locator(`#e-${key}`);

test.beforeEach(async ({ page }) => {
  await openSite(page, '/');
  await page.locator('#trial-form').scrollIntoViewIfNeeded();
});

test('empty form: an error at every required field, focus on the first, nothing sent', async ({ page }) => {
  const calls = await mockTrial(page);
  await submit(page).click();
  await expect(errorOf(page, 'name')).toHaveText('Напишите, как к вам обращаться.');
  await expect(errorOf(page, 'phone')).toContainText('Укажите телефон');
  await expect(errorOf(page, 'for')).toContainText('Выберите, для кого занятие');
  await expect(errorOf(page, 'consent')).toContainText('согласие');
  await expect(page.locator('#f-name')).toBeFocused();
  for (const id of ['#f-name', '#f-phone', '#f-consent']) await expect(page.locator(id)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#for-group')).toHaveClass(/is-invalid/);
  expect(calls).toHaveLength(0);

  // Errors clear while the person fixes the fields
  await page.locator('#f-name').fill('Анна');
  await expect(errorOf(page, 'name')).toBeEmpty();
  await expect(page.locator('#f-name')).not.toHaveAttribute('aria-invalid', /.*/);
  await page.locator('input[name="for"][value="adult"]').check();
  await expect(errorOf(page, 'for')).toBeEmpty();
  await page.locator('#f-consent').check();
  await expect(errorOf(page, 'consent')).toBeEmpty();
});

test('name: one letter or digits only are rejected', async ({ page }) => {
  await mockTrial(page);
  for (const bad of ['А', '12345', '  --  ']) {
    await page.locator('#f-name').fill(bad);
    await submit(page).click();
    await expect(errorOf(page, 'name')).not.toBeEmpty();
  }
  await page.locator('#f-name').fill('Ли');
  await expect(errorOf(page, 'name')).toBeEmpty();
});

test.describe('phone mask', () => {
  const cases: [string, string][] = [
    ['9161234567', '+7 (916) 123-45-67'],
    ['89161234567', '+7 (916) 123-45-67'],
    ['+79161234567', '+7 (916) 123-45-67'],
    ['916', '+7 (916) '],
  ];
  for (const [typed, shown] of cases) {
    test(`typing ${typed}`, async ({ page }) => {
      await phone(page).click();
      await expect(phone(page)).toHaveValue('+7 (');
      await phone(page).pressSequentially(typed);
      await expect(phone(page)).toHaveValue(shown);
    });
  }

  for (const pasted of ['+7 (916) 123-45-67', '8 916 123 45 67', '+79161234567', '9161234567', '8(916)1234567']) {
    test(`pasting ${pasted}`, async ({ page }) => {
      await phone(page).click();
      await page.keyboard.insertText(pasted);
      await expect(phone(page)).toHaveValue('+7 (916) 123-45-67');
    });
  }

  test('autofill / password manager value (set at once, as fill() does)', async ({ page }) => {
    for (const v of ['+79161234567', '89161234567', '+7 916 123-45-67']) {
      await phone(page).fill(v);
      await expect(phone(page)).toHaveValue('+7 (916) 123-45-67');
    }
  });

  test('Backspace and Delete next to a bracket or a dash remove the digit, caret stays in place', async ({ page }) => {
    await phone(page).click();
    await phone(page).pressSequentially('9161234567');
    const caret = () => page.evaluate(() => (document.getElementById('f-phone') as HTMLInputElement).selectionStart);
    const setCaret = (n: number) => page.evaluate((n) => (document.getElementById('f-phone') as HTMLInputElement).setSelectionRange(n, n), n);
    // «+7 (916) 123-45-67»: caret right after «)» (index 8)
    await setCaret(8);
    await page.keyboard.press('Backspace');
    await expect(phone(page)).toHaveValue('+7 (911) 234-56-7');
    expect(await caret()).toBe(6);
    // Caret right before «-» (index 12): Delete removes the next digit, not nothing
    await phone(page).fill('');
    await phone(page).click();
    await phone(page).pressSequentially('9161234567');
    await setCaret(12);
    await page.keyboard.press('Delete');
    await expect(phone(page)).toHaveValue('+7 (916) 123-56-7');
    // Erasing everything leaves an empty field once it loses focus
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.locator('#f-name').focus();
    await expect(phone(page)).toHaveValue('');
  });

  test('short number: «нужно 10 цифр»', async ({ page }) => {
    await mockTrial(page);
    await phone(page).click();
    await phone(page).pressSequentially('91612');
    await submit(page).click();
    await expect(errorOf(page, 'phone')).toContainText('10 цифр');
  });
});

test('a child: the age list appears, is required, and works with the keyboard', async ({ page, isMobile }) => {
  await mockTrial(page);
  const box = page.locator('#f-age-box');
  await expect(page.locator('#age-wrap')).toHaveClass(/is-hidden/);
  await page.locator('input[name="for"][value="child"]').check();
  await expect(page.locator('#age-wrap')).not.toHaveClass(/is-hidden/);
  await expect(box).toHaveAttribute('aria-required', 'true');

  await page.locator('#f-name').fill('Анна');
  await phone(page).fill('9161234567');
  await page.locator('#f-consent').check();
  await submit(page).click();
  await expect(errorOf(page, 'age')).toHaveText('Выберите возраст ребёнка.');
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute('aria-invalid', 'true');

  test.skip(isMobile, 'keyboard part: no hardware keyboard on phones');
  await page.keyboard.press('ArrowDown');
  await expect(box).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#f-age-list')).toBeVisible();
  await page.keyboard.press('End');
  await expect(box).toHaveAttribute('aria-activedescendant', /f-age-opt-14/);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await expect(box.locator('.lb__value')).toHaveText('5 лет');
  expect(await page.locator('#f-age').inputValue()).toBe('5');
  await expect(errorOf(page, 'age')).toBeEmpty();
  // Letters jump to the option, Escape closes without choosing
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(box).toHaveAttribute('aria-activedescendant', /f-age-opt-9/); // «12 лет»
  await page.keyboard.press('Escape');
  expect(await page.locator('#f-age').inputValue()).toBe('5');
  // Back to an adult: the age is cleared and no longer required
  await page.locator('input[name="for"][value="adult"]').check();
  await expect(page.locator('#age-wrap')).toHaveClass(/is-hidden/);
  expect(await page.locator('#f-age').inputValue()).toBe('');
  await expect(box).toHaveAttribute('tabindex', '-1');
});

test('venue list: every venue from the config, picked with the mouse or a tap, closes on an outside click', async ({ page }) => {
  const box = page.locator('#f-base-box');
  const options = page.locator('#f-base-list [role="option"]');
  await box.click();
  await expect(options).toHaveCount(CONFIG.bases.length + 1);
  for (const [i, b] of CONFIG.bases.entries()) {
    await expect(options.nth(i + 1).locator('.lb__name')).toHaveText(b.title);
  }
  await options.nth(2).click();
  await expect(box.locator('.lb__value')).toHaveText(CONFIG.bases[1].title);
  expect(await page.locator('#f-base').inputValue()).toBe(`${CONFIG.bases[1].title} — ${CONFIG.bases[1].address}`);
  await expect(options.nth(2)).toHaveAttribute('aria-selected', 'true');
  await box.click();
  await expect(page.locator('#f-base-list')).toBeVisible();
  await page.locator('.form__head h3').click();
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#f-base-list')).toBeHidden();
});

test('the drop-down list stays inside the screen', async ({ page }) => {
  const box = page.locator('#f-base-box');
  // The field at the very bottom of the screen: the list opens upwards
  await page.evaluate(() => {
    const el = document.getElementById('f-base-box')!;
    window.scrollTo({ top: scrollY + el.getBoundingClientRect().bottom - innerHeight + 10, behavior: 'instant' });
  });
  await box.click();
  const list = await page.locator('#f-base-list').boundingBox();
  const vh = page.viewportSize()!.height;
  expect(list!.y).toBeGreaterThanOrEqual(60);
  expect(list!.y + list!.height).toBeLessThanOrEqual(vh);
});

test('counters follow the optional fields', async ({ page }) => {
  await page.locator('#f-time').fill('будни после 18:00');
  await expect(page.locator('#c-time')).toHaveText('17 / 120');
  await page.locator('#f-comment').fill('а'.repeat(600));
  await expect(page.locator('#f-comment')).toHaveValue('а'.repeat(500));
  await expect(page.locator('#c-comment')).toHaveText('500 / 500');
});

test('success: one request with exactly the fields of the form, then «Заявка принята»', async ({ page }) => {
  const calls = await mockTrial(page, () => ({ status: 200, body: 'a1b2c3d4-0000-4000-8000-000000000000', delay: 1500 }));
  await fillValid(page, 'child');
  await page.locator('input[name="level"][value="some"]').check();
  await page.locator('#f-base-box').click();
  await page.locator('#f-base-list [role="option"]').nth(1).click();
  await page.locator('#f-time').fill('  выходные утром ');
  await page.locator('#f-comment').fill('Левша');
  await submit(page).click();
  // Sending: the button says so and further presses and Enter send nothing more
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.form__submit-text')).toHaveText('Отправка');
  await expect(page.locator('#trial-form')).toHaveAttribute('aria-busy', 'true');
  await submit(page).click({ force: true });
  await page.locator('#f-name').press('Enter');
  await expect(page.locator('#trial-success')).toBeVisible();
  await expect(page.locator('#trial-form')).toBeHidden();
  await expect(page.locator('#trial-success')).toBeFocused();
  await expect(page.locator('#trial-success')).toBeInViewport();
  expect(calls).toHaveLength(1);
  expect(calls[0].headers.apikey).toBe(CONFIG.trialApi.key);
  expect(calls[0].headers['content-type']).toContain('application/json');
  expect(calls[0].body).toEqual({
    p_name: 'Анна',
    p_phone: '+79161234567',
    p_for: 'child',
    p_child_age: 9,
    p_level: 'some',
    p_base: `${CONFIG.bases[0].title} — ${CONFIG.bases[0].address}`,
    p_preferred: 'выходные утром',
    p_comment: 'Левша',
    p_consent: true,
  });
});

test('an adult without optional fields sends nulls, and Enter in a field submits', async ({ page }) => {
  const calls = await mockTrial(page);
  await fillValid(page, 'adult');
  await page.locator('#f-name').press('Enter');
  await expect(page.locator('#trial-success')).toBeVisible();
  expect(calls[0].body).toMatchObject({ p_for: 'adult', p_child_age: null, p_level: null, p_base: null, p_preferred: null, p_comment: null });
});

test('a server error at a field survives the click on «Отправить» (the click is not lost to a jump of the button)', async ({ page }) => {
  allowConsoleErrors(page, /Failed to load resource/);
  const calls = await mockTrial(page, (n) => (n === 0 ? { status: 400, body: { message: 'invalid_phone' } } : { status: 200, body: 'id' }));
  await fillValid(page);
  await submit(page).click();
  await expect(phone(page)).toBeFocused();
  const y = (await submit(page).boundingBox())!.y;
  await submit(page).click();
  await expect(page.locator('#trial-success')).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(y).toBeGreaterThan(0);
});

const SERVER_ANSWERS: { name: string; status: number; body: unknown; field?: string; alert?: RegExp }[] = [
  { name: 'too many requests (429)', status: 429, body: { message: 'too_many_requests' }, alert: /Слишком много заявок/ },
  { name: 'too_many_requests in the body', status: 400, body: { code: 'P0001', message: 'too_many_requests' }, alert: /Слишком много заявок/ },
  { name: 'invalid_name', status: 400, body: { code: 'P0001', message: 'invalid_name' }, field: 'name' },
  { name: 'invalid_phone', status: 400, body: { code: 'P0001', message: 'invalid_phone' }, field: 'phone' },
  { name: 'invalid_age', status: 400, body: { code: 'P0001', message: 'invalid_age' }, field: 'age' },
  { name: 'consent_required', status: 400, body: { code: 'P0001', message: 'consent_required' }, field: 'consent' },
  { name: 'server error (500, not JSON)', status: 500, body: '<html>', alert: /Не\sполучилось отправить заявку/ },
];

for (const answer of SERVER_ANSWERS) {
  test(`server answer: ${answer.name} — shown, typed data kept, can resend`, async ({ page }) => {
    allowConsoleErrors(page, /Failed to load resource/);
    const calls = await mockTrial(page, (n) => (n === 0 ? { status: answer.status, body: answer.body } : { status: 200, body: 'id' }));
    await fillValid(page, answer.field === 'age' ? 'child' : 'adult');
    await submit(page).click();
    if (answer.alert) {
      await expect(page.locator('#form-alert')).toHaveText(answer.alert);
      await expect(page.locator('#form-alert')).toContainText(CONFIG.contacts.phoneText.replace(/ /g, ' '));
    } else {
      await expect(errorOf(page, answer.field!)).not.toBeEmpty();
    }
    await expect(page.locator('.form__submit-text')).toHaveText('Отправить заявку');
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'false');
    await expect(page.locator('#f-name')).toHaveValue('Анна');
    await expect(phone(page)).toHaveValue('+7 (916) 123-45-67');
    await submit(page).click();
    await expect(page.locator('#trial-success')).toBeVisible();
    await expect(page.locator('#form-alert')).toBeEmpty();
    expect(calls).toHaveLength(2);
  });
}

test('no network: «Проверьте подключение к интернету.»', async ({ page }) => {
  allowConsoleErrors(page, /Failed to load resource|ERR_INTERNET_DISCONNECTED|NetworkError|Load failed|network connection|Cross-Origin Request Blocked/i);
  await mockTrial(page, () => 'abort');
  await fillValid(page);
  await submit(page).click();
  await expect(page.locator('#form-alert')).toHaveText('Проверьте подключение к интернету.');
  await expect(page.locator('#form-alert')).toHaveAttribute('role', 'alert');
});

test('no answer for 20 seconds: «Сервер не ответил»', async ({ page }) => {
  allowConsoleErrors(page, /Failed to load resource|abort/i);
  await page.clock.install();
  await page.reload();
  await page.clock.runFor(100);
  await mockTrial(page, () => 'hang');
  await fillValid(page);
  await submit(page).click();
  await expect(page.locator('.form__submit-text')).toHaveText('Отправка');
  await page.clock.runFor(20_500);
  await expect(page.locator('#form-alert')).toContainText('Сервер не ответил');
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'false');
  // The request left unanswered on purpose: let the browser drop it, or closing the page waits for it (WebKit)
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('fields: autocomplete, keyboards and labels for autofill and screen readers', async ({ page }) => {
  await expect(page.locator('#f-name')).toHaveAttribute('autocomplete', 'name');
  await expect(phone(page)).toHaveAttribute('autocomplete', 'tel');
  await expect(phone(page)).toHaveAttribute('type', 'tel');
  for (const id of ['f-name', 'f-phone', 'f-time', 'f-comment']) {
    const size = await page.locator(`#${id}`).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size, `${id}: at least 16 px, or iOS zooms in on focus`).toBeGreaterThanOrEqual(16);
    await expect(page.locator(`#${id}`)).toHaveAccessibleName(/.+/);
  }
  await page.locator('input[name="for"][value="child"]').check();
  await expect(page.locator('#f-age-box')).toHaveAccessibleName(/Возраст ребёнка/);
  await expect(page.locator('#f-base-box')).toHaveAccessibleName('Площадка');
  await expect(page.locator('#f-consent')).toHaveAccessibleName(/согласие на\sобработку/);
});

test('the send button reads black on clay (4.5:1 at least)', async ({ page }) => {
  const colors = await submit(page).evaluate((b) => [getComputedStyle(b.querySelector('.form__submit-text')!).color, getComputedStyle(b).backgroundColor]);
  expect(colors).toEqual(['rgb(8, 8, 8)', 'rgb(244, 117, 50)']);
});

test('keyboard choice in a list is not overridden by a mouse resting over it while it scrolls (Safari)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no mouse and hardware keyboard on phones');
  await page.locator('input[name="for"][value="child"]').check();
  const box = page.locator('#f-age-box');
  await box.focus();
  await page.keyboard.press('ArrowDown');
  const list = (await page.locator('#f-age-list').boundingBox())!;
  // The cursor stays over the middle of the list; only the keyboard is used from here
  await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(box.locator('.lb__value')).toHaveText('6 лет');
});
