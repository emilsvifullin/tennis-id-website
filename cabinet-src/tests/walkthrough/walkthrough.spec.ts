import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, openCabinet, test } from '../cabinet/fixtures';

/**
 * The whole cabinet walked through as a person does it, by taps and nothing else: every screen of the player's cabinet
 * and of the club's panel, every list, sheet, menu and dialog opened and closed again. After each step: the screen
 * asked for is there, the page does not scroll sideways, nothing on it has thrown.
 *
 * The same walk runs on real devices from the app's repository (ios/QA/Web, `WebWalkthrough.swift`), with the screen
 * recorded. Here `TENNIS_WALK_SHOTS=1` keeps a screenshot of every step and `TENNIS_WALK_VIDEO=1` a video of the walk,
 * to look through frame by frame.
 */

test.use({ video: process.env.TENNIS_WALK_VIDEO ? 'on' : 'off' });
// A walk is long: some 60 steps, each waiting for its screen to come. Each step keeps the usual 5 s for that.
test.describe.configure({ timeout: 240_000 });

class Walk {
  private errors: string[] = [];
  private count = 0;

  constructor(
    private page: Page,
    private info: TestInfo,
  ) {
    page.on('pageerror', (error) => this.errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') this.errors.push(message.text());
    });
  }

  /** One step: what the finger does, then what has to be on the screen after it. */
  async step(name: string, act: () => Promise<unknown>, then: () => Promise<unknown>) {
    await test.step(name, async () => {
      await act();
      await then();
      // Sheets and dialogs come and go with a motion: the checks below look at where it ends.
      await this.page.waitForTimeout(350);
      const sideways = await this.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways, `${name}: the page scrolls sideways by ${sideways}px`).toBeLessThanOrEqual(1);
      expect(this.errors, `${name}: errors on the page`).toEqual([]);
      if (process.env.TENNIS_WALK_SHOTS) {
        this.count += 1;
        await this.info.attach(`${String(this.count).padStart(2, '0')} ${name}`, {
          body: await this.page.screenshot(),
          contentType: 'image/png',
        });
      }
    });
  }
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();
const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name }).first();
const dialog = (page: Page) => page.locator('[role=dialog], [role=alertdialog]').last();
const menu = (page: Page) => page.locator('.menu-pop').last();
/** A day of the week strip: a tab in the club's panel, a button (or a tab) in the player's week. */
const day = (page: Page, name: RegExp) => page.getByRole('tab', { name }).or(page.getByRole('button', { name })).first();

/** A tab of the bar (or of the side column on a wide screen). */
const tab = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(`^${name}`) }).last();

/**
 * A section, reached as a person reaches it: from a conversation open on a phone (no tab bar there) back first; the
 * settings on a wide screen from the profile's menu at the bottom of the side column, where they live.
 */
async function goTo(page: Page, name: string) {
  if (!(await tab(page, name).isVisible()) && (await link(page, 'Назад').isVisible())) {
    await back(page);
    // The list comes back with a motion; the tab bar with it.
    await expect(page.getByRole('navigation').last()).toBeVisible();
  }
  const wide = (page.viewportSize()?.width ?? 0) >= 900;
  if (!wide || name !== 'Настройки') return tab(page, name).click();
  await page.getByRole('button', { name: /меню профиля/ }).click();
  await page.getByRole('menuitem', { name }).click();
}

/** A menu goes away with a tap beside it, as on a phone. */
async function tapBeside(page: Page, layer: Locator) {
  const box = (await layer.boundingBox())!;
  const viewport = page.viewportSize()!;
  // The side with more room: never on the menu, never on what opened it.
  const x = box.x > viewport.width - box.x - box.width ? 8 : viewport.width - 8;
  const y = Math.min(viewport.height - 120, box.y + box.height + 40);
  await page.mouse.click(x, y);
}

async function back(page: Page) {
  await link(page, 'Назад').click();
}

test.describe('the player’s cabinet, walked through', () => {
  test('schedule, membership, payment, chats, settings', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'schedule');

    // MARK: Schedule
    await walk.step('the schedule', async () => {}, async () => {
      await expect(button(page, /выбрать дату/)).toBeVisible();
      await expect(button(page, 'Отменить запись')).toBeVisible();
    });
    await walk.step('next week', () => button(page, 'Следующая неделя').click(), () =>
      expect(button(page, /14 – 20 дек/)).toBeVisible(),
    );
    await walk.step('the week before', () => button(page, 'Предыдущая неделя').click(), () =>
      expect(button(page, /7 – 13 дек/)).toBeVisible(),
    );
    await walk.step('the calendar', () => button(page, /выбрать дату/).click(), () =>
      expect(button(page, 'Следующий месяц')).toBeVisible(),
    );
    await walk.step('the calendar: next month and back', async () => {
      await button(page, 'Следующий месяц').click();
      await button(page, 'Предыдущий месяц').click();
    }, () => expect(dialog(page).getByRole('button', { name: /^16/ })).toBeVisible());
    await walk.step('the calendar: the 16th', () => dialog(page).getByRole('button', { name: /^16/ }).first().click(), async () => {
      await expect(button(page, 'Следующий месяц')).toBeHidden();
      await expect(button(page, /14 – 20 дек/)).toBeVisible();
    });
    // The demo's today is Saturday the 5th: the cabinet opens on the week of the next training, «Сегодня» goes to today's.
    await walk.step('today', () => button(page, 'Сегодня').click(), () => expect(button(page, /30 нояб\. – 6 дек/)).toBeVisible());
    await walk.step('the week of the next training', () => button(page, 'Следующая неделя').click(), () =>
      expect(button(page, /7 – 13 дек/)).toBeVisible(),
    );
    await walk.step('Wednesday', () => day(page, /^Среда, 9 декабря/).click(), () =>
      expect(day(page, /^Среда, 9 декабря/)).toBeVisible(),
    );
    await walk.step('Monday', () => day(page, /^Понедельник, 7 декабря/).click(), () =>
      expect(button(page, 'Отменить запись')).toBeVisible(),
    );
    await walk.step('cancelling the training: asked first', () => button(page, 'Отменить запись').click(), () =>
      expect(button(page, 'Не отменять')).toBeVisible(),
    );
    await walk.step('cancelling the training: not after all', () => button(page, 'Не отменять').click(), async () => {
      await expect(button(page, 'Не отменять')).toBeHidden();
      await expect(button(page, 'Отменить запись')).toBeVisible();
    });

    // MARK: Membership
    await walk.step('the membership', () => goTo(page, 'Абонемент'), () => expect(button(page, 'Продлить')).toBeVisible());
    await walk.step('the missed training: its dates', () => button(page, /За 16 декабря/).click(), () =>
      expect(button(page, 'Подтвердить запись')).toBeVisible(),
    );
    await walk.step('the missed training: another date', () => dialog(page).getByRole('radio', { name: /22 декабря/ }).click(), () =>
      expect(button(page, 'Подтвердить запись')).toBeVisible(),
    );
    await walk.step('the missed training: closed', () => dialog(page).getByRole('button', { name: 'Закрыть' }).click(), () =>
      expect(button(page, 'Подтвердить запись')).toBeHidden(),
    );
    await walk.step('renewing', () => button(page, 'Продлить').click(), () => expect(button(page, 'Оплатить по СБП')).toBeVisible());
    await walk.step('renewing: more and fewer', async () => {
      await button(page, 'Больше').click();
      await button(page, 'Меньше').click();
    }, () => expect(button(page, 'Оплатить по СБП')).toBeVisible());
    await walk.step('renewing: closed', () => button(page, 'Закрыть').click(), () => expect(button(page, 'Продлить')).toBeVisible());
    await walk.step('a question about paying', () => button(page, 'Вопрос по оплате').click(), () =>
      expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeVisible(),
    );
    await walk.step('a question about paying: the topic taken away', () => button(page, 'Убрать тему').click(), () =>
      expect(button(page, 'Убрать тему')).toBeHidden(),
    );

    // MARK: Chats
    // A phone shows the list of chats; a wide screen opens the player's only conversation, with the club, at once.
    await walk.step('the chats', () => goTo(page, 'Чаты'), () =>
      expect(link(page, /Поддержка/).or(page.getByRole('textbox', { name: 'Сообщение' })).first()).toBeVisible(),
    );
    await walk.step('the support chat', async () => {
      if (await link(page, /Поддержка/).isVisible()) await link(page, /Поддержка/).click();
    }, () => expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeVisible());
    await walk.step('the support chat: a message typed', () => page.getByRole('textbox', { name: 'Сообщение' }).fill('Проверка'), () =>
      expect(button(page, 'Отправить')).toBeEnabled(),
    );
    await walk.step('the support chat: sent', () => button(page, 'Отправить').click(), () =>
      expect(page.getByRole('textbox', { name: 'Сообщение' })).toHaveValue(''),
    );
    await walk.step('the chats again', async () => {
      if (await link(page, 'Назад').isVisible()) await back(page);
    }, () => expect(link(page, /Поддержка/).or(page.getByRole('textbox', { name: 'Сообщение' })).first()).toBeVisible());

    // MARK: Settings
    await walk.step('the settings', () => goTo(page, 'Настройки'), () => expect(button(page, 'Выйти')).toBeVisible());
    await walk.step('the name: edited in place', () => page.getByRole('button', { name: 'Изменить', exact: true }).click(), () =>
      expect(button(page, 'Сохранить')).toBeVisible(),
    );
    await walk.step('the name: left as it was', () => button(page, 'Отмена').click(), () => expect(button(page, 'Сохранить')).toBeHidden());
    await walk.step('the sign-in address', () => button(page, 'Почта для входа').click(), () => expect(dialog(page)).toBeVisible());
    await walk.step('the sign-in address: closed', () => dialog(page).getByRole('button', { name: 'Отмена' }).click(), () =>
      expect(page.locator('[role=alertdialog]')).toHaveCount(0),
    );
    // Shown where it can be done: Safari on an iPhone or iPad (how to, in words) and a browser that offers its own
    // install prompt (Chrome with the cabinet's service worker; the tests keep service workers off).
    if (await button(page, /Установить на экран/).isVisible()) {
      await walk.step('installing on the home screen', () => button(page, /Установить на экран/).click(), () =>
        expect(dialog(page)).toBeVisible(),
      );
      await walk.step('installing: understood', () => dialog(page).getByRole('button', { name: 'OK' }).click(), () =>
        expect(page.locator('[role=alertdialog]')).toHaveCount(0),
      );
    }
    await walk.step('deleting the account: asked first', () => button(page, 'Удалить аккаунт').click(), () =>
      expect(dialog(page).getByRole('button', { name: 'Удалить' })).toBeVisible(),
    );
    await walk.step('deleting the account: not after all', () => dialog(page).getByRole('button', { name: 'Отмена' }).click(), () =>
      expect(page.locator('[role=alertdialog]')).toHaveCount(0),
    );
    await walk.step('signing out: asked first', () => button(page, 'Выйти').click(), () => expect(dialog(page)).toBeVisible());
    await walk.step('signing out: not after all', () => dialog(page).getByRole('button', { name: 'Отмена' }).click(), () =>
      expect(page.locator('[role=alertdialog]')).toHaveCount(0),
    );
    await walk.step('back to the schedule', () => goTo(page, 'Расписание'), () => expect(button(page, /выбрать дату/)).toBeVisible());
  });
});

test.describe('the club’s panel, walked through', () => {
  test('schedule, players, chats, settings', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'schedule', 'admin');

    // MARK: Schedule
    await walk.step('the week', async () => {}, () => expect(button(page, 'Действия с расписанием')).toBeVisible());
    await walk.step('the schedule’s menu', () => button(page, 'Действия с расписанием').click(), () =>
      expect(menu(page).getByRole('menuitem', { name: /Составить расписание/ })).toBeVisible(),
    );
    await walk.step('the schedule’s menu: a tap beside it', () => tapBeside(page, menu(page)), () => expect(menu(page)).toHaveCount(0));
    await walk.step('next week', () => button(page, 'Следующая неделя').click(), () => expect(button(page, /7 – 13 дек/)).toBeVisible());
    await walk.step('the week before', () => button(page, 'Предыдущая неделя').click(), () =>
      expect(button(page, /30 нояб\. – 6 дек/)).toBeVisible(),
    );
    await walk.step('the calendar', () => button(page, /выбрать дату/).click(), () => expect(button(page, 'Следующий месяц')).toBeVisible());
    await walk.step('the calendar: today', () => dialog(page).getByRole('button', { name: 'Сегодня' }).click(), () =>
      expect(button(page, 'Следующий месяц')).toBeHidden(),
    );
    await walk.step('Monday', () => page.getByRole('tab', { name: /^Пн, 30 ноября/ }).click(), () =>
      expect(page.getByRole('tab', { name: /^Пн, 30 ноября/ })).toHaveAttribute('aria-selected', 'true'),
    );
    await walk.step('Saturday', () => page.getByRole('tab', { name: /^Сб, 5 декабря/ }).click(), () =>
      expect(button(page, /Утренняя группа/)).toBeVisible(),
    );
    await walk.step('a training', () => button(page, /Утренняя группа/).click(), () => expect(dialog(page)).toBeVisible());
    await walk.step('a training: closed', () => dialog(page).getByRole('button', { name: 'Закрыть' }).first().click(), () =>
      expect(page.locator('[role=dialog]')).toHaveCount(0),
    );

    // MARK: Players
    await walk.step('the players', () => goTo(page, 'Игроки'), () => expect(link(page, /Все игроки/)).toBeVisible());
    await walk.step('all players', () => link(page, /Все игроки/).click(), () => expect(page.getByRole('searchbox')).toBeVisible());
    await walk.step('all players: searched', () => page.getByRole('searchbox').fill('Анна'), () =>
      expect(link(page, /Мария Ким/)).toBeHidden(),
    );
    await walk.step('a player’s card', () => link(page, /Анна Смирнова/).click(), () => expect(link(page, /Позвонить/)).toBeVisible());
    await walk.step('back to all players', () => back(page), () => expect(page.getByRole('searchbox')).toBeVisible());
    await walk.step('back to the players', () => back(page), () => expect(link(page, /Все игроки/)).toBeVisible());
    await walk.step('the trial requests', () => link(page, /Заявки на пробное/).click(), () => expect(link(page, /Павел/)).toBeVisible());
    await walk.step('a trial request', () => link(page, /Павел/).click(), () => expect(link(page, /Позвонить/)).toBeVisible());
    await walk.step('back to the trial requests', () => back(page), () => expect(link(page, /Павел/)).toBeVisible());
    await walk.step('back to the players, again', () => back(page), () => expect(link(page, /Смена частоты/)).toBeVisible());
    for (const [list, name] of [
      ['Смена частоты', 'the frequency requests'],
      ['Ждут оплаты', 'the payments waiting'],
      ['Лист ожидания', 'the waiting list'],
    ] as const) {
      await walk.step(name, () => link(page, new RegExp(list)).click(), () => expect(link(page, 'Назад')).toBeVisible());
      await walk.step(`${name}: back`, () => back(page), () => expect(link(page, /Все игроки/)).toBeVisible());
    }

    // MARK: Chats
    await walk.step('the chats', () => goTo(page, 'Чаты'), () => expect(link(page, /Анна Смирнова/)).toBeVisible());
    await walk.step('a conversation', () => link(page, /Анна Смирнова/).click(), () =>
      expect(page.getByRole('textbox', { name: 'Сообщение' })).toBeVisible(),
    );
    await walk.step('a conversation: an answer typed', () => page.getByRole('textbox', { name: 'Сообщение' }).fill('Да, открыт'), () =>
      expect(button(page, 'Отправить')).toBeEnabled(),
    );
    await walk.step('a conversation: sent', () => button(page, 'Отправить').click(), () =>
      expect(page.getByRole('textbox', { name: 'Сообщение' })).toHaveValue(''),
    );
    await walk.step('the chats again', async () => {
      if (await link(page, 'Назад').isVisible()) await back(page);
    }, () => expect(link(page, /Мария Ким/)).toBeVisible());

    // MARK: Settings
    await walk.step('the settings', () => goTo(page, 'Настройки'), () => expect(link(page, 'Группы и корты')).toBeVisible());
    await walk.step('groups and courts', () => link(page, 'Группы и корты').click(), () => expect(button(page, 'Новая группа')).toBeVisible());
    await walk.step('a group', () => link(page, /^Начинающие 1/).click(), () => expect(link(page, 'Назад')).toBeVisible());
    await walk.step('back to the groups', () => back(page), () => expect(button(page, 'Новая группа')).toBeVisible());
    await walk.step('a group’s menu', () => button(page, 'Действия с группой «Начинающие 1»').click(), () =>
      expect(menu(page).getByRole('menuitem', { name: 'Изменить' })).toBeVisible(),
    );
    await walk.step('a group’s menu: a tap beside it', () => tapBeside(page, menu(page)), () => expect(menu(page)).toHaveCount(0));
    await walk.step('a new group', () => button(page, 'Новая группа').click(), () => expect(dialog(page)).toBeVisible());
    await walk.step('a new group: closed', () => dialog(page).getByRole('button', { name: 'Закрыть' }).click(), () =>
      expect(page.locator('[role=dialog]')).toHaveCount(0),
    );
    await walk.step('a new court', () => button(page, 'Новый корт').click(), () => expect(dialog(page)).toBeVisible());
    await walk.step('a new court: closed', () => dialog(page).getByRole('button', { name: 'Закрыть' }).click(), () =>
      expect(page.locator('[role=dialog]')).toHaveCount(0),
    );
    await walk.step('a court', () => button(page, /^VITASPORT/).click(), () => expect(dialog(page)).toBeVisible());
    await walk.step('a court: closed', () => dialog(page).getByRole('button', { name: 'Закрыть' }).first().click(), () =>
      expect(page.locator('[role=dialog]')).toHaveCount(0),
    );
    await walk.step('back to the settings', () => back(page), () => expect(link(page, 'История оплат')).toBeVisible());
    for (const [row, name] of [
      ['История оплат', 'the payments'],
      ['Реквизиты для перевода', 'the transfer details'],
      ['Уведомления', 'the notifications'],
    ] as const) {
      await walk.step(name, () => link(page, row).click(), () => expect(link(page, 'Назад')).toBeVisible());
      await walk.step(`${name}: back`, () => back(page), () => expect(link(page, 'История оплат')).toBeVisible());
    }
    await walk.step('the authenticator: asked first', () => page.getByRole('switch', { name: 'Код из приложения-аутентификатора' }).click({ force: true }), () =>
      expect(dialog(page)).toBeVisible(),
    );
    await walk.step('the authenticator: kept', () => dialog(page).getByRole('button', { name: 'Отмена' }).click(), () =>
      expect(page.locator('[role=alertdialog]')).toHaveCount(0),
    );
    await walk.step('back to the schedule', () => goTo(page, 'Расписание'), () =>
      expect(button(page, 'Действия с расписанием')).toBeVisible(),
    );
  });
});
