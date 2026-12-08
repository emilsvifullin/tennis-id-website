import type { Page } from '@playwright/test';
import { expect, openCabinet, test } from '../cabinet/fixtures';
import { back, button, dialog, goTo, link, menu, Walk } from './walk';

/**
 * Every action of both cabinets done as a person does it, and its result checked on the screen: a court and a group
 * added, changed and removed, the schedule composed and called off, a player's level, groups and absences changed, a
 * payment marked, requests answered, settings changed; on the player's side a training cancelled and made up, a
 * membership renewed and paid by transfer, a frequency asked for, the profile and notifications changed.
 *
 * The demo data answer as the server does (scripts/cabinet-demo.js): what an action changes is what the next screen
 * shows. Each test starts from the demo's own data.
 */

test.use({ video: process.env.TENNIS_WALK_VIDEO ? 'on' : 'off' });
test.describe.configure({ timeout: 240_000 });

const toast = (page: Page, text: string | RegExp) => expect(page.getByRole('status')).toContainText(text);
const option = (page: Page, name: string | RegExp) => page.getByRole('option', { name }).first();
const menuItem = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name }).first();
const field = (page: Page, name: string) => dialog(page).getByRole('textbox', { name });
/** A day of the player's schedule, picked in the calendar (December). */
async function openDay(page: Page, date: number) {
  await button(page, /выбрать дату/).click();
  await dialog(page).getByRole('button', { name: new RegExp(`^${date}(\\D|$)`) }).first().click();
  await page.getByRole('tab', { name: new RegExp(`, ${date} декабря`) }).click();
}
/** A confirmation box: its action button, by name. */
const confirm = (page: Page, name: string) => page.getByRole('alertdialog').getByRole('button', { name, exact: true });

test.describe('the club’s panel, every action', () => {
  test('courts and groups: add, change, remove', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'settings/groups', 'admin');
    await expect(button(page, 'Новый корт')).toBeVisible();

    // MARK: A court
    await walk.step('a new court', () => button(page, 'Новый корт').click(), async () => {
      await field(page, 'Название').fill('Север');
      await field(page, 'Адрес').fill('ул. Северная, 1');
    });
    await walk.step('the court saved', () => dialog(page).getByRole('button', { name: 'Сохранить' }).click(), async () => {
      await toast(page, 'Корт добавлен');
      await expect(button(page, /^Север ул\. Северная, 1/)).toBeVisible();
    });
    await walk.step('the court renamed', async () => {
      await button(page, /^Север ул\. Северная/).click();
      await field(page, 'Название').fill('Север-2');
      await dialog(page).getByRole('button', { name: 'Сохранить' }).click();
    }, async () => {
      await toast(page, 'Корт сохранён');
      await expect(button(page, /^Север-2/)).toBeVisible();
    });
    await walk.step('the court removed', async () => {
      await button(page, /^Север-2/).click();
      await dialog(page).getByRole('button', { name: 'Удалить корт' }).click();
      await confirm(page, 'Удалить').click();
    }, () => expect(button(page, /^Север-2/)).toHaveCount(0));
    await walk.step('a court with groups is not removed', async () => {
      await button(page, /^VITASPORT/).click();
      await dialog(page).getByRole('button', { name: 'Удалить корт' }).click();
    }, () => expect(page.getByRole('alertdialog')).toContainText('Корт «VITASPORT» занят'));
    await walk.step('…and stays', async () => {
      await page.getByRole('alertdialog').getByRole('button').first().click();
      await dialog(page).getByRole('button', { name: 'Закрыть' }).click();
    }, () => expect(button(page, /^VITASPORT/)).toBeVisible());

    // MARK: A group
    await walk.step('a new group', () => button(page, 'Новая группа').click(), async () => {
      await dialog(page).getByPlaceholder('Например, «Начинающие»').fill('Вечерняя');
      await dialog(page).getByPlaceholder('Имя').fill('Олег');
    });
    await walk.step('its court, day, time and places', async () => {
      await dialog(page).getByRole('button', { name: /^Корт:/ }).click();
      await option(page, 'Катукова').click();
      await dialog(page).getByRole('button', { name: /^День:/ }).click();
      await option(page, 'Пятница').click();
      await dialog(page).getByRole('button', { name: /^Время:/ }).click();
      await page.getByRole('listbox', { name: 'Часы' }).getByRole('option', { name: '18' }).click();
      await page.getByRole('listbox', { name: 'Минуты' }).getByRole('option', { name: '30' }).click();
      await dialog(page).getByRole('group', { name: 'Мест' }).getByRole('button', { name: 'Больше' }).click();
    }, async () => {
      await expect(dialog(page).getByRole('button', { name: 'Корт: Катукова' })).toBeVisible();
      await expect(dialog(page).getByRole('button', { name: 'День: Пятница' })).toBeVisible();
      await expect(dialog(page).getByRole('button', { name: 'Время: 18:30' })).toBeVisible();
    });
    await walk.step('the group saved', () => dialog(page).getByRole('button', { name: /^Создать|^Сохранить/ }).click(), async () => {
      await toast(page, 'Группа создана');
      await expect(link(page, /^Вечерняя Пятница, 18:30 · Катукова 0\/7/)).toBeVisible();
    });
    await walk.step('the group changed', async () => {
      await button(page, 'Действия с группой «Вечерняя»').click();
      await menuItem(page, 'Изменить').click();
      await dialog(page).getByPlaceholder('Например, «Начинающие»').fill('Вечерняя пятница');
      await dialog(page).getByRole('button', { name: /^Сохранить/ }).click();
    }, async () => {
      await toast(page, 'Группа сохранена');
      await expect(link(page, /^Вечерняя пятница Пятница, 18:30/)).toBeVisible();
    });
    await walk.step('its schedule composed', async () => {
      await button(page, 'Действия с группой «Вечерняя пятница»').click();
      await menuItem(page, 'Составить расписание').click();
    }, () => expect(page.getByRole('alertdialog')).toContainText(/Добавлено тренировок: \d+/));
    await walk.step('…and composed again: nothing new', async () => {
      await page.getByRole('alertdialog').getByRole('button').first().click();
      await button(page, 'Действия с группой «Вечерняя пятница»').click();
      await menuItem(page, 'Составить расписание').click();
    }, () => expect(page.getByRole('alertdialog')).toContainText('Тренировки уже в расписании'));
    await walk.step('the group removed', async () => {
      await page.getByRole('alertdialog').getByRole('button').first().click();
      await button(page, 'Действия с группой «Вечерняя пятница»').click();
      await menuItem(page, 'Удалить').click();
      await confirm(page, 'Удалить').click();
    }, () => expect(link(page, /^Вечерняя пятница/)).toHaveCount(0));
  });

  test('a group’s players: add, move, remove', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'settings/groups', 'admin');
    await walk.step('the group', () => link(page, /^Продвинутые/).click(), () =>
      expect(page.getByRole('heading', { name: /Игроки 3 из 4/ })).toBeVisible(),
    );
    await walk.step('players added', () => button(page, 'Добавить игроков').click(), () =>
      expect(dialog(page).getByRole('heading', { name: 'Добавить игроков' })).toBeVisible(),
    );
    await walk.step('one picked and added', async () => {
      await dialog(page).getByRole('button', { name: /Наиля Макухина|Ольга Лебедева/ }).first().click();
      await dialog(page).getByRole('button', { name: /^Добавить/ }).last().click();
    }, async () => {
      await toast(page, 'Игрок добавлен');
      await expect(page.getByRole('heading', { name: /Игроки 4 из 4/ })).toBeVisible();
    });
    const first = page.getByRole('button', { name: /^Действия: / }).first();
    const name = ((await first.getAttribute('aria-label')) ?? '').replace('Действия: ', '');
    await walk.step('a player moved to another group', async () => {
      await first.click();
      await menuItem(page, 'Перевести в группу').click();
      // The morning group has room (4 of 6): moved without asking.
      await menuItem(page, /^Утренняя группа · 4\/6/).click();
    }, async () => {
      await toast(page, 'Переведён в «Утренняя группа»');
      await expect(page.getByRole('heading', { name: /Игроки 3 из 4/ })).toBeVisible();
      await expect(link(page, new RegExp(`^${name}`))).toHaveCount(0);
    });
    const next = page.getByRole('button', { name: /^Действия: / }).first();
    const other = ((await next.getAttribute('aria-label')) ?? '').replace('Действия: ', '');
    await walk.step('a player removed from the group', async () => {
      await next.click();
      await menuItem(page, 'Убрать из группы').click();
    }, async () => {
      await expect(page.getByRole('heading', { name: /Игроки 2 из 4/ })).toBeVisible();
      await expect(link(page, new RegExp(`^${other}`))).toHaveCount(0);
    });
    await walk.step('the moved player is in the other group', async () => {
      await back(page);
      await link(page, /^Утренняя группа/).click();
    }, () => expect(link(page, new RegExp(`^${name}`))).toBeVisible());
  });

  test('the schedule: compose, call off, restore, absences and makeups', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'schedule', 'admin');
    await expect(button(page, /Утренняя группа/)).toBeVisible();

    await walk.step('the schedule composed', async () => {
      await button(page, 'Действия с расписанием').click();
      await menuItem(page, 'Составить расписание').click();
      await dialog(page).getByRole('button', { name: 'по 28 февраля' }).click();
      await dialog(page).getByRole('button', { name: 'Составить' }).click();
    }, () => expect(page.getByRole('alertdialog')).toContainText(/Добавлено тренировок: \d+|Тренировки уже в расписании/));
    await page.getByRole('alertdialog').getByRole('button').first().click();

    // A training of today, Saturday: a player marked absent, offered a makeup, put back.
    await walk.step('a training opened', () => button(page, /^09:00\D+10:30 Утренняя группа/).click(), () =>
      expect(dialog(page).getByRole('heading', { name: /Пришли|Записано|Состав/ })).toBeVisible(),
    );
    await walk.step('the roster: a player’s menu', () => dialog(page).getByRole('button', { name: 'Анна Смирнова' }).click(), () =>
      expect(menu(page)).toBeVisible(),
    );
    await page.keyboard.press('Escape');
    await dialog(page).getByRole('button', { name: 'Закрыть' }).click();

    // Next week's training: nothing has begun, absences and calling off are open.
    await walk.step('next week', () => button(page, 'Следующая неделя').click(), () =>
      expect(button(page, /7 – 13 дек/)).toBeVisible(),
    );
    await walk.step('Monday', () => page.getByRole('tab', { name: /^Пн, 7 декабря/ }).click(), () =>
      expect(button(page, /^19:00\D+20:30 Начинающие 1/)).toBeVisible(),
    );
    await walk.step('the training', () => button(page, /^19:00\D+20:30 Начинающие 1/).click(), () =>
      expect(dialog(page).getByRole('button', { name: 'Анна Смирнова' })).toBeVisible(),
    );
    await walk.step('a player will not come, with a makeup', async () => {
      await dialog(page).getByRole('button', { name: 'Анна Смирнова' }).click();
      await menuItem(page, 'Не придёт, с отработкой').click();
    }, () => expect(dialog(page).getByRole('button', { name: /Анна Смирнова/ })).toContainText(/отработк/i));
    await walk.step('…dates offered to her', async () => {
      await dialog(page).getByRole('button', { name: /Анна Смирнова/ }).click();
      await menuItem(page, 'Записать на отработку').click();
      // iOS 26 can lose the roster in its accessibility tree when the date picker closes over it.
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await expect(page.getByRole('dialog', { name: 'Отработка' })).toBeVisible();
      await page.goBack();
      await expect(page.getByRole('dialog', { name: 'Занятие' }).getByRole('button', { name: /Анна Смирнова/ })).toBeFocused();
      await dialog(page).getByRole('button', { name: /Анна Смирнова/ }).click();
      await menuItem(page, 'Записать на отработку').click();
      // Her own groups are not offered: the dates are other groups' trainings with room.
      await expect(dialog(page).getByRole('button', { name: /Дети 7–10|Утренняя группа/ })).toHaveCount(0);
      await dialog(page).getByRole('button', { name: /^Ср, 16 декабря, 20:00 Продвинутые/ }).click();
      await dialog(page).getByRole('button', { name: /^Ср, 23 декабря, 20:00 Продвинутые/ }).click();
      await expect(dialog(page).getByRole('button', { name: 'Записать', exact: true })).toBeDisabled();
      await dialog(page).getByRole('button', { name: 'Предложить' }).click();
    }, async () => {
      await toast(page, 'Даты отправлены игроку');
      await expect(page.getByRole('dialog', { name: 'Занятие' }).getByRole('button', { name: /Анна Смирнова/ })).toBeFocused();
    });
    await walk.step('…a makeup booked for her', async () => {
      await dialog(page).getByRole('button', { name: /Анна Смирнова/ }).click();
      await menuItem(page, 'Записать на отработку').click();
      await dialog(page).getByRole('button', { name: /^Ср, 9 декабря, 20:00 Продвинутые 2\/4/ }).click();
      await dialog(page).getByRole('button', { name: 'Записать', exact: true }).click();
      const sure = confirm(page, 'Записать');
      if (await sure.isVisible().catch(() => false)) await sure.click();
    }, () => expect(dialog(page).getByRole('button', { name: /^Анна Смирнова/ })).toContainText('Перенос на отработку'));
    await walk.step('…put back into the roster', async () => {
      await dialog(page).getByRole('button', { name: /Анна Смирнова/ }).click();
      await menuItem(page, 'Вернуть в состав').click();
    }, () => expect(dialog(page).getByRole('button', { name: 'Анна Смирнова', exact: true })).toBeVisible());
    await walk.step('the training called off', async () => {
      await dialog(page).getByRole('button', { name: 'Отменить занятие' }).click();
      await dialog(page).getByRole('textbox').fill('Корт закрыт');
      // A date offered instead: the players of the group choose it or not.
      await dialog(page).getByRole('button', { name: /^Ср, 9 декабря, 20:00 Продвинутые/ }).click();
      await dialog(page).getByRole('button', { name: 'Подтвердить отмену' }).click();
    }, () => expect(button(page, /^19:00\D+20:30 Начинающие 1/)).toContainText(/Отмен/i));
    await walk.step('…and restored', async () => {
      await button(page, /^19:00\D+20:30 Начинающие 1/).click();
      await dialog(page).getByRole('button', { name: 'Вернуть занятие' }).click();
    }, async () => {
      // The sheet closes with the change made.
      await expect(dialog(page)).toHaveCount(0);
      await expect(button(page, /^19:00\D+20:30 Начинающие 1/)).not.toContainText(/Отмен/i);
    });
    await walk.step('the whole day called off', async () => {
      await button(page, 'Действия с расписанием').click();
      await menuItem(page, /^Отменить день · Пн, 7 декабря/).click();
      await dialog(page).getByRole('textbox').fill('Ремонт кортов');
      await dialog(page).getByRole('button', { name: 'Отменить' }).click();
    }, async () => {
      await expect(button(page, /^19:00\D+20:30 Начинающие 1/)).toContainText(/Отмен/i);
      await expect(button(page, /^20:30\D+22:00 Любители/)).toContainText(/Отмен/i);
    });
  });

  test('a player: level, groups, removal', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'players/all', 'admin');
    await walk.step('the card', () => link(page, /Анна Смирнова/).click(), async () => {
      await expect(button(page, 'Уровень: Любитель')).toBeVisible();
      // Her membership and her groups' next trainings, as the server tells them.
      await expect(page.getByText(/31\sдекабря/).first()).toBeVisible();
      await expect(page.getByText('Нет занятий')).toHaveCount(0);
    });
    await walk.step('the level changed', async () => {
      await button(page, 'Уровень: Любитель').click();
      await option(page, /Продвинут/).click();
    }, () => expect(button(page, /^Уровень: Продвинут/)).toBeVisible());
    await walk.step('a group joined', () => button(page, /^Продвинутые Среда/).click(), () =>
      expect(button(page, /^Продвинутые Среда, 20:00 · 4\/4/)).toHaveAttribute('aria-pressed', 'true'),
    );
    await walk.step('a group left', async () => {
      await button(page, /^Любители Понедельник/).click();
      const sure = page.getByRole('alertdialog').getByRole('button').last();
      if (await sure.isVisible().catch(() => false)) await sure.click();
    }, () => expect(button(page, /^Любители Понедельник, 20:30 · 5\/6/)).toHaveAttribute('aria-pressed', 'false'));
    await walk.step('the card again: the changes kept', async () => {
      await back(page);
      await link(page, /Анна Смирнова/).click();
    }, async () => {
      await expect(button(page, /^Уровень: Продвинут/)).toBeVisible();
      await expect(button(page, /^Продвинутые Среда/)).toHaveAttribute('aria-pressed', 'true');
      await expect(button(page, /^Любители Понедельник/)).toHaveAttribute('aria-pressed', 'false');
    });
    await walk.step('the account removed', async () => {
      await button(page, 'Удалить аккаунт игрока').click();
      await dialog(page).getByRole('textbox', { name: 'Основание' }).fill('Просьба игрока');
      await dialog(page).getByRole('button', { name: /^Удалить/ }).last().click();
      const sure = confirm(page, 'Удалить');
      if (await sure.isVisible().catch(() => false)) await sure.click();
    }, async () => {
      await toast(page, 'Аккаунт удалён');
      await expect(link(page, /Анна Смирнова/)).toHaveCount(0);
    });
  });

  test('requests and payments: mark, answer, statuses', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'players/payments', 'admin');
    await walk.step('a payment marked as paid by transfer', async () => {
      await button(page, 'Отметить').click();
      await menuItem(page, 'Оплачено переводом').click();
    }, async () => {
      await toast(page, 'Оплата отмечена');
      await expect(link(page, /Дмитрий Орлов/)).toHaveCount(0);
    });
    await walk.step('the frequency request', async () => {
      await back(page);
      await link(page, /^Смена частоты/).click();
      await link(page, /Мария Ким/).click();
    }, () => expect(button(page, 'Сделано')).toBeVisible());
    await walk.step('answered: done', async () => {
      await page.getByRole('textbox', { name: /Необязательно/ }).fill('Добавили среду, 20:00');
      await button(page, 'Сделано').click();
    }, () => toast(page, 'Отмечено: сделано'));
    await walk.step('the list shows it answered', async () => {
      if (await link(page, 'Назад').isVisible()) await back(page);
    }, () => expect(link(page, /Мария Ким/)).not.toContainText('Новый'));
    await walk.step('a trial request', async () => {
      await goTo(page, 'Игроки');
      await link(page, /^Заявки на пробное/).click();
      await link(page, /Павел/).click();
    }, () => expect(button(page, 'Новая')).toHaveAttribute('aria-pressed', 'true'));
    for (const status of ['Связались', 'Записан на пробное', 'Отказ']) {
      await walk.step(`its status: ${status}`, () => button(page, status).click(), () =>
        expect(button(page, status)).toHaveAttribute('aria-pressed', 'true'),
      );
    }
    await walk.step('the request removed', async () => {
      await button(page, 'Удалить заявку').click();
      await confirm(page, 'Удалить').click();
    }, async () => {
      await expect(page.getByRole('heading', { name: 'Заявки на пробное', level: 1 })).toBeVisible();
      await expect(link(page, /Павел/)).toHaveCount(0);
    });
  });

  test('a frequency request declined, with a reply', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'players/frequency', 'admin');
    await walk.step('the request', () => link(page, /Мария Ким/).click(), () => expect(button(page, 'Отклонить')).toBeVisible());
    await walk.step('declined', async () => {
      await page.getByRole('textbox', { name: /Необязательно/ }).fill('В среду мест нет');
      await button(page, 'Отклонить').click();
    }, () => toast(page, 'Запрос отклонён'));
  });

  test('settings: transfer details (the club’s notification switches are in push.spec)', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'settings/transfer', 'admin');
    const receiver = page.getByRole('textbox', { name: 'Получатель' });
    await walk.step('the transfer details', async () => {}, async () => {
      await expect(receiver).toBeVisible();
      await expect(button(page, 'Сохранить')).toBeDisabled();
    });
    await walk.step('changed and saved', async () => {
      await receiver.fill('Иван Петрович И.');
      await button(page, 'Сохранить').click();
    }, () => toast(page, 'Реквизиты сохранены'));
    await walk.step('kept after leaving', async () => {
      await back(page);
      await link(page, /^Реквизиты/).click();
    }, () => expect(receiver).toHaveValue('Иван Петрович И.'));
  });

  test('settings: the code from the app, kept and turned off', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'settings', 'admin');
    const code = page.getByRole('switch', { name: 'Код из приложения-аутентификатора' });
    await walk.step('the switch on', async () => {}, () => expect(code).toBeChecked());
    await walk.step('asked first', () => code.click({ force: true }), async () => {
      await expect(page.getByRole('alertdialog')).toBeVisible();
      // While asked, the switch still shows the setting as it is.
      await expect(code).toBeChecked();
    });
    await walk.step('called off: still on', async () => {
      await page.waitForTimeout(400); // read before answering, as a person does
      await page.getByRole('alertdialog').getByRole('button', { name: 'Отмена' }).click();
    }, async () => {
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(code).toBeChecked();
    });
    await walk.step('turned off', async () => {
      await code.click({ force: true });
      await page.waitForTimeout(400);
      await confirm(page, 'Выключить').click();
    }, async () => {
      await toast(page, 'Код из приложения выключен');
      await expect(code).not.toBeChecked();
    });
    await walk.step('turned on again: its setting up opens', () => code.click({ force: true }), () =>
      expect(page).toHaveURL(/#\/settings\/authenticator/),
    );
  });

  test('chats: a player’s messages read and answered', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'chats', 'admin');
    const anna = link(page, /Анна Смирнова/);
    const message = (text: string) => page.locator('.msg', { hasText: text });
    await walk.step('the chats', async () => {}, async () => {
      await expect(anna).toContainText('А в субботу корт открыт?');
      await expect(anna.locator('.chat-row__badge')).toHaveText('2');
      await expect(page.getByLabel('непрочитанных: 2').first()).toBeAttached();
    });
    await walk.step('her conversation: hers on the left, the club’s on the right', () => anna.click(), async () => {
      await expect(message('А в субботу корт открыт?')).not.toHaveClass(/msg--mine/);
      await expect(message('Видим отмену')).toHaveClass(/msg--mine/);
    });
    await walk.step('an answer sent', async () => {
      await page.getByRole('textbox', { name: 'Сообщение' }).fill('Да, с девяти утра');
      await button(page, 'Отправить').click();
    }, () => expect(message('Да, с девяти утра')).toHaveClass(/msg--mine/));
    await walk.step('the chats again: read, her chat first, the answer its last line', async () => {
      if (await link(page, 'Назад').isVisible()) await back(page);
    }, async () => {
      await expect(anna).toContainText('Вы: Да, с девяти утра');
      await expect(anna.locator('.chat-row__badge')).toHaveCount(0);
      await expect(page.locator('a.thread').first()).toContainText('Анна Смирнова');
      await expect(link(page, /Мария Ким/).locator('.chat-row__badge')).toHaveText('1');
      await expect(page.getByLabel('непрочитанных: 1').first()).toBeAttached();
    });
  });
});

test.describe('the player’s cabinet, every action', () => {
  test('a training: cancelled with a makeup, the makeup booked, cancelled, given up, the training returned', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'schedule');
    await walk.step('the training sheet', () => button(page, 'Отменить запись').click(), () =>
      expect(dialog(page).getByRole('heading', { name: '7 декабря' })).toBeVisible(),
    );
    // «Отменить запись» on the schedule opens the sheet already asking: the cancellation is confirmed there.
    await walk.step('cancel: asked to confirm', async () => {}, () =>
      expect(dialog(page).getByRole('heading', { name: 'Занятие сохраним для отработки' })).toBeVisible(),
    );
    await walk.step('cancelled', () => dialog(page).getByRole('button', { name: 'Подтвердить отмену' }).click(), () =>
      toast(page, 'Запись отменена. Занятие сохранено для отработки'),
    );
    await walk.step('the makeup dates', async () => {
      if (await dialog(page).isVisible()) return;
      await button(page, /^Выбрать время|^Подробнее/).click();
    }, async () => {
      await expect(dialog(page).getByRole('radio').first()).toBeVisible();
      // The toast of the cancellation takes no tap meant for the sheet: over «Выбрать» it once did, and on the
      // smallest phones the sheet reaches the top, where the toast stands, over «Закрыть».
      const under = await page.evaluate(() => {
        const toasts = [...document.querySelectorAll('.toast')].map((t) => t.getBoundingClientRect());
        return [...document.querySelectorAll<HTMLElement>('[role="dialog"] button, [role="dialog"] [role="radio"]')]
          .filter((b) => {
            const r = b.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const covered = r.width > 0 && toasts.some((t) => x > t.left && x < t.right && y > t.top && y < t.bottom);
            return covered && !b.contains(document.elementFromPoint(x, y));
          })
          .map((b) => b.getAttribute('aria-label') || b.textContent?.trim());
      });
      expect(under, 'a tap on the sheet’s buttons taken by a toast').toEqual([]);
    });
    let picked = '';
    await walk.step('a date picked and booked', async () => {
      const date = dialog(page).getByRole('radio').first();
      picked = ((await date.getAttribute('aria-label')) ?? (await date.textContent()) ?? '').trim();
      await date.click();
      await dialog(page).getByRole('button', { name: 'Подтвердить запись' }).click();
    }, () => toast(page, /^Отработка:\s/));
    // The cancelled training leaves its day; the makeup stands on the day picked.
    await walk.step('Monday the 7th: the training is gone from it', async () => {}, () =>
      expect(page.getByRole('tab', { name: /Понедельник, 7 декабря, тренировок нет/ })).toBeVisible(),
    );
    const dayOf = Number(/(\d+)\s+декабря/.exec(picked)?.[1]);
    await walk.step(`the makeup on the ${dayOf}th`, () => openDay(page, dayOf), () =>
      expect(page.getByText(/Отработка за 7\sдекабря/).first()).toBeVisible(),
    );
    await walk.step('the makeup booking cancelled', async () => {
      await button(page, 'Отменить запись').click();
      await dialog(page).getByRole('button', { name: /Подтвердить отмену|Отменить запись/ }).click();
    }, async () => {
      await toast(page, /Запись отменена/);
      // The 15th is free again; the nearest training offered is one the player comes to, not the 16th called off.
      await expect(button(page, /^Ближайшая/)).toContainText(/21\sдекабря/);
    });
    await walk.step('Monday the 7th: the training back, waiting for a makeup', () => openDay(page, 7), () =>
      expect(button(page, /^Выбрать время/)).toBeVisible(),
    );
    await walk.step('the makeup given up', async () => {
      await button(page, /^Выбрать время/).click();
      await dialog(page).getByRole('button', { name: 'Время не подходит' }).click();
      // The confirming button takes the place of the one just tapped and ignores a tap in its first quarter second
      // (a double tap must not confirm): a person reads the question before tapping again.
      await page.waitForTimeout(400);
      await dialog(page).getByRole('button', { name: 'Подтвердить' }).click();
    }, () => expect(dialog(page).getByRole('button', { name: 'Вернуть запись' })).toBeVisible());
    await walk.step('the training returned', () => dialog(page).getByRole('button', { name: 'Вернуть запись' }).click(), () =>
      toast(page, 'Вы снова записаны'),
    );
    await walk.step('the schedule: the training is the player’s again', async () => {
      if (await dialog(page).isVisible()) await dialog(page).getByRole('button', { name: /Закрыть|Назад/ }).first().click();
    }, () => expect(button(page, 'Отменить запись')).toBeVisible());
  });

  test('a makeup from the membership: booked, undone on the schedule', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'membership');
    await walk.step('the makeup', () => button(page, /^За 16 декабря/).click(), () =>
      expect(dialog(page).getByRole('radio', { name: /22 декабря/ })).toBeVisible(),
    );
    await walk.step('a date booked', async () => {
      await dialog(page).getByRole('radio', { name: /22 декабря/ }).click();
      await dialog(page).getByRole('button', { name: 'Подтвердить запись' }).click();
    }, async () => {
      await toast(page, /Отработка:\s22\sдекабря/);
      await expect(page.getByRole('heading', { name: /^Отработки/ })).toHaveCount(0);
    });
    await walk.step('the 22nd on the schedule: the makeup', async () => {
      await goTo(page, 'Расписание');
      await openDay(page, 22);
    }, () => expect(page.getByText(/Отработка за 16\sдекабря/).first()).toBeVisible());
    await walk.step('the booking cancelled', async () => {
      await button(page, 'Отменить запись').click();
      await dialog(page).getByRole('button', { name: /Подтвердить отмену|Отменить запись/ }).click();
    }, () => toast(page, /Запись отменена/));
    await walk.step('the membership: the makeup open again', () => goTo(page, 'Абонемент'), () =>
      expect(button(page, /^За 16 декабря/)).toBeVisible(),
    );
  });

  test('membership: renewed, paid by transfer, a frequency asked for and taken back', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'membership');
    await walk.step('renewal', () => button(page, 'Продлить').click(), () => expect(button(page, 'Оплатить по СБП')).toBeVisible());
    await walk.step('one more time a week: a request', () => button(page, 'Больше').click(), () =>
      expect(button(page, 'Отправить запрос')).toBeVisible(),
    );
    await walk.step('the request sent', () => button(page, 'Отправить запрос').click(), () =>
      expect(page.getByText('Запрос отправлен')).toBeVisible(),
    );
    await walk.step('the request taken back', () => button(page, 'Отменить запрос').click(), () =>
      expect(button(page, /Отправить запрос|Оплатить по СБП/)).toBeVisible(),
    );
    await walk.step('back to the price', async () => {
      if (await button(page, 'Меньше').isEnabled()) await button(page, 'Меньше').click();
    }, () => expect(button(page, 'Оплатить по СБП')).toBeVisible());
    await walk.step('pay by SBP: the bill', () => button(page, 'Оплатить по СБП').click(), () =>
      expect(button(page, 'Перевод отправлен')).toBeVisible(),
    );
    await walk.step('the amount copied', () => button(page, /Скопировать сумму/).click(), () =>
      expect(button(page, 'Сумма скопирована')).toBeVisible(),
    );
    await walk.step('the transfer reported', async () => {
      await expect(button(page, 'Перевод отправлен')).toBeEnabled();
      await button(page, 'Перевод отправлен').click();
    }, () => expect(page.getByText(/Проверяем|проверит|получен|отправлен/i).first()).toBeVisible());
  });

  test('the club called a training off: a replacement date taken', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'schedule', 'replacement');
    await expect(button(page, 'Отменить запись')).toBeVisible();
    await walk.step('Wednesday the 9th: called off by the club', () => page.getByRole('tab', { name: /Среда, 9 декабря/ }).click(), async () => {
      await expect(page.getByText('Корт на ремонте')).toBeVisible();
      await expect(button(page, /^Выбрать время · 2 варианта/)).toBeVisible();
    });
    await walk.step('the dates', () => button(page, /^Выбрать время/).click(), () =>
      expect(dialog(page).getByRole('radiogroup', { name: 'Даты замены' })).toBeVisible(),
    );
    await walk.step('the 18th taken', async () => {
      await dialog(page).getByRole('radio', { name: /18 декабря/ }).click();
      await dialog(page).getByRole('button', { name: 'Подтвердить запись' }).click();
    }, () => toast(page, /Замена:\s18\sдекабря/));
    await walk.step('the 18th on the schedule: the replacement', () => openDay(page, 18), () =>
      expect(page.getByText(/Замена за 9\sдекабря/).first()).toBeVisible(),
    );
  });

  test('the club called a training off: no date suits', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'schedule', 'replacement');
    await expect(button(page, 'Отменить запись')).toBeVisible();
    await walk.step('the dates', async () => {
      await page.getByRole('tab', { name: /Среда, 9 декабря/ }).click();
      await button(page, /^Выбрать время/).click();
    }, () => expect(dialog(page).getByRole('button', { name: 'Время не подходит' })).toBeVisible());
    await walk.step('none suits', async () => {
      await dialog(page).getByRole('button', { name: 'Время не подходит' }).click();
      // As above: the confirming button ignores a tap in its first quarter second.
      await page.waitForTimeout(400);
      await dialog(page).getByRole('button', { name: 'Подтвердить' }).click();
    }, () => expect(dialog(page).getByRole('button', { name: 'Подтвердить' })).toHaveCount(0));
    await walk.step('the day says so', async () => {
      if (await dialog(page).isVisible()) await dialog(page).getByRole('button', { name: /Закрыть|Назад/ }).first().click();
    }, () => expect(button(page, /^Выбрать время/)).toHaveCount(0));
  });

  test('signing out', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'settings');
    await walk.step('sign out: asked first', () => button(page, 'Выйти').click(), () =>
      expect(page.getByRole('alertdialog')).toContainText('Выйти из аккаунта?'),
    );
    await walk.step('signed out: the sign-in screen', () => confirm(page, 'Выйти').click(), () =>
      expect(page.getByRole('button', { name: 'Войти' })).toBeVisible(),
    );
  });

  test('deleting the account', async ({ page }, info) => {
    const walk = new Walk(page, info);
    await openCabinet(page, 'settings');
    await walk.step('delete: asked first', () => button(page, 'Удалить аккаунт').click(), () =>
      expect(page.getByRole('alertdialog')).toContainText('Удалить аккаунт?'),
    );
    await walk.step('deleted: the sign-in screen', () => confirm(page, 'Удалить').click(), () =>
      expect(page.getByRole('button', { name: 'Войти' })).toBeVisible(),
    );
  });

  test('settings: profile, notifications', async ({ page, isMobile, browserName }, info) => {
    const walk = new Walk(page, info);
    // A tab of Safari on an iPhone or iPad gets no notifications: in place of the switches, how to get them.
    const tabOnIOS = isMobile && browserName === 'webkit';
    await openCabinet(page, 'settings');
    await walk.step('the profile edited', async () => {
      await page.getByRole('button', { name: 'Изменить', exact: true }).click();
      await page.getByLabel('Имя', { exact: true }).fill('Анна-Мария');
      await button(page, 'Сохранить').click();
    }, () => expect(page.getByRole('heading', { name: 'Анна-Мария Смирнова' })).toBeVisible());
    if (tabOnIOS) {
      await walk.step('notifications: how to get them on an iPhone', async () => {}, async () => {
        await expect(page.getByText('На iPhone и iPad уведомления приходят, когда кабинет установлен на экран «Домой».')).toBeVisible();
        await expect(page.getByRole('switch')).toHaveCount(0);
      });
    } else {
      for (const name of ['Сообщения клуба', 'Абонемент и оплата', 'Изменения и отмены']) {
        await walk.step(`notifications: ${name} off`, () => page.getByRole('switch', { name }).click(), () =>
          expect(page.getByRole('switch', { name })).not.toBeChecked(),
        );
      }
    }
    await walk.step('kept after leaving', async () => {
      await goTo(page, 'Расписание');
      await goTo(page, 'Настройки');
    }, async () => {
      await expect(page.getByRole('heading', { name: 'Анна-Мария Смирнова' })).toBeVisible();
      if (!tabOnIOS) await expect(page.getByRole('switch', { name: 'Сообщения клуба' })).not.toBeChecked();
    });
  });
});
