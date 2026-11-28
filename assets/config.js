/*
 * Настройки сайта в одном месте: цены, площадки, контакты и адрес заявки.
 * Поменяли здесь — поменялось на всех страницах (цены, карточки площадок, список в форме).
 * Суммы — в рублях, числами без пробелов.
 */
window.TENNIS_CONFIG = {
  prices: {
    abon8:      { title: "Абонемент 2 раза в неделю", sessions: 8, total: 28000, perSession: 3500 },
    abon4:      { title: "Абонемент 1 раз в неделю", sessions: 4, total: 15000 },
    single:     { title: "Разовая тренировка", amount: 3750 },
    trial:      { title: "Пробное занятие", amount: 3000 },
    individual: { title: "Индивидуальная тренировка", from: 9500 },
    split:      { title: "Сплит: двое и тренер", from: 10500 },
    seasonDiscountPercent: 10,
    racketPerHour: 500
  },

  // short — короткое имя для крупного набора на сайте (если нет, берётся title)
  bases: [
    { id: "zhivopisnaya", title: "Живописная", address: "ул. Живописная, 21 стр. 5", note: "На базе школы Дмитрия Бузинного" },
    { id: "katukova", title: "Маршала Катукова", short: "Катукова", address: "ул. Маршала Катукова, 26", note: "" },
    { id: "lodochnaya", title: "Лодочная", address: "ул. Лодочная, 15 стр. 1А", note: "" },
    { id: "krylatskaya", title: "Крылатская", address: "ул. Крылатская, 2 стр. 31", note: "" }
  ],

  contacts: {
    phone: "+79099438888",
    phoneText: "+7 (909) 943-88-88",
    telegram: "https://t.me/tennis_matchpoint",
    email: "tennis@tennismp.ru",
    appSupport: "tennisid@yandex.ru"
  },

  trialApi: {
    url: "https://xnxhlfuncxyzdfdmqlkb.supabase.co/rest/v1/rpc/tennis_request_trial",
    key: "sb_publishable_Ij5UIKkrMHbdPOZeSo6gqw_2XkYypC_"
  }
};
