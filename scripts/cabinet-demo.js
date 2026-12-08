// Демо-данные для scripts/cabinet-screens.mjs: вставляется в cabinet/index.html перед кодом кабинета.
// Подменяет часы, сессию, fetch и WebSocket: ни один запрос не уходит на сервер, в базе ничего не появляется.
// Игрок в группе пн/ср 19:00 на Живописной, декабрь оплачен, 16-е отменено заранее и ждёт отработки.
(function () {
  // Сервер разработки (vite.config.ts) и проверочный сервер собранного кабинета (cabinet-src/tests/mobile/serve.mjs)
  // вставляют скрипт с TENNIS_DEMO_GATE: демо включается только по просьбе. `?devdemo` (или `?devdemo=admin`, любой
  // режим ниже) запоминается в cookie этого браузера; `?devdemo=off` выключает и убирает демо-вход. Кабинет,
  // установленный на экран «Домой», cookie Safari не получает: пока демо включено, оба сервера ставят в страницу
  // ссылку на `manifest.webmanifest?devdemo=…` и отдают его со `start_url` с тем же флагом — установленный кабинет
  // открывается сразу на демо. В сборку этот скрипт не попадает.
  if (window.TENNIS_DEMO_GATE) {
    var ask = new URLSearchParams(location.search).get('devdemo');
    if (ask === 'off') {
      document.cookie = 'tennis-dev-demo=; path=/; max-age=0; samesite=lax';
      try {
        var kept = JSON.parse(localStorage.getItem('tennis-id-auth') || 'null');
        if (kept && kept.refresh_token === 'demo') localStorage.removeItem('tennis-id-auth');
      } catch (e) { /* нет хранилища */ }
      return;
    }
    if (ask !== null) document.cookie = 'tennis-dev-demo=' + encodeURIComponent(ask || 'player') + '; path=/; max-age=31536000; samesite=lax';
    var on = /(?:^|;\s*)tennis-dev-demo=([^;]*)/.exec(document.cookie);
    if (!on) return;
    window.TENNIS_DEMO = decodeURIComponent(on[1]);
  }
  var NOW = Date.parse('2026-12-05T09:41:00+03:00');
  var RealDate = Date, shift = NOW - RealDate.now();
  // ?still=1 — часы демо стоят: обратный отсчёт не тикает, кадры до и после жеста сравнимы в проверках.
  var STILL = new URLSearchParams(location.search).get('still') !== null;
  function FakeDate() {
    var a = Array.prototype.slice.call(arguments);
    if (!a.length) return new RealDate(STILL ? NOW : RealDate.now() + shift);
    return new (Function.prototype.bind.apply(RealDate, [null].concat(a)))();
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = function () { return STILL ? NOW : RealDate.now() + shift; };
  FakeDate.UTC = RealDate.UTC; FakeDate.parse = RealDate.parse;
  window.Date = FakeDate;

  // Панель клуба открывается после второго шага входа (код 000000 — неверный, 111111 — устаревший, другие подходят):
  // ?demo=admin — панель клуба, вход с кодом из приложения-аутентификатора;
  // ?demo=admin-mail — панель клуба, вход с кодом из письма (приложение не включено; #/settings/authenticator — его
  //   подключение);
  // ?demo=admin-code — перед панелью экран кода из приложения; ?demo=admin-letter — экран кода из письма.
  var DEMO = new URLSearchParams(location.search).get('demo') || window.TENNIS_DEMO || null;
  // ?demo=full и ?demo=admin-full — те же кабинеты, набитые данными со всеми вариациями: десятки игроков, длинные
  // имена, без телефона, все статусы занятий, несколько оплат и заявок во всех статусах, переписки с фото и файлами.
  var FULL = DEMO === 'full' || DEMO === 'admin-full';
  var ADMIN = DEMO === 'admin' || DEMO === 'admin-full' || DEMO === 'admin-code' || DEMO === 'admin-mail' || DEMO === 'admin-letter';
  var SESSION = '00000000-0000-4000-8000-0000000000a1';
  // Сессия прошла шаг по коду из письма: сервер помнит это у себя, кабинет — в localStorage.
  var letterPassed = DEMO === 'admin-mail';
  if (letterPassed) localStorage.setItem('tennis-second-step', SESSION);
  // Экран кода всякий раз начинается с непройденного шага и без отправленного письма: отметки прошлого открытия
  // (у демо одна и та же сессия) иначе пропустили бы его.
  if (DEMO === 'admin-letter' || DEMO === 'admin-code') {
    localStorage.removeItem('tennis-second-step');
    localStorage.removeItem('tennis-second-step-letter');
  }
  var UID = '00000000-0000-4000-8000-000000000001';
  var meta = DEMO === 'full' ? { first_name: 'Александра-Виктория', last_name: 'Константинопольская-Щедрина' } : { first_name: 'Анна', last_name: 'Смирнова' };
  var user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'anna@example.com', user_metadata: meta, app_metadata: { provider: 'email' }, created_at: '2026-09-01T10:00:00Z' };
  var factor = { id: '00000000-0000-4000-8000-0000000000f1', friendly_name: 'Tennis ID', factor_type: 'totp', status: 'verified', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
  if (DEMO === 'admin' || DEMO === 'admin-full' || DEMO === 'admin-code') user.factors = [factor];
  function b64(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
  var exp = Math.floor(NOW / 1000) + 86400 * 365;
  // Код из приложения делает токен aal2; код из письма токен не меняет (aal1), сервер помнит сессию.
  var aal = DEMO === 'admin' || DEMO === 'admin-full' ? 'aal2' : 'aal1';
  function makeToken(level) {
    aal = level;
    return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, exp: exp, role: 'authenticated', email: user.email, user_metadata: meta, aal: level, session_id: SESSION, amr: [{ method: 'password', timestamp: Math.floor(NOW / 1000) }] }) + '.c2ln';
  }
  var token = makeToken(aal);
  function stored(t, until) { return JSON.stringify({ access_token: t, token_type: 'bearer', expires_in: 86400 * 365, expires_at: until, refresh_token: 'demo', user: user }); }
  // ?demo=signin — экран входа без сессии; вход, регистрация, код из письма и восстановление пароля работают:
  // пароль «wrong» — неверный, адрес с «new» — неизвестный, код 000000 — неверный, любой другой код подходит.
  // ?demo=unreachable — вход на этом устройстве истёк, а сервер недоступен: экран «Нет связи» вместо формы входа.
  // ?demo=down — сервер отвечает ошибкой: «Не удалось загрузить». ?demo=waiting — игрок ещё не в группе.
  // Все демо — один и тот же пользователь (UID), а кабинет помнит последние ответы сервера по пользователю: после демо
  // игрока демо клуба открывалось бы с запомненным профилем игрока, и раздел игрока поправлял адрес клуба на
  // расписание (iPhone, проверка жестов, 8 декабря). Другое демо — с чистого листа; перезагрузка того же демо (и
  // открытие без сети) по-прежнему показывает запомненное.
  if (localStorage.getItem('tennis-demo-kind') !== String(DEMO)) {
    Object.keys(localStorage).forEach(function (key) { if (key.indexOf('tennis-kept:') === 0) localStorage.removeItem(key); });
    localStorage.setItem('tennis-demo-kind', String(DEMO));
  }
  if (DEMO === 'signin') localStorage.removeItem('tennis-id-auth');
  else localStorage.setItem('tennis-id-auth', stored(token, DEMO === 'unreachable' ? Math.floor(NOW / 1000) - 3600 : exp));
  localStorage.setItem('tennis-last-cabinet', 'player');

  var court = { id: 'court-zh', name: 'Живописная', address: 'ул. Живописная, 21 стр. 5', short_address: 'Живописная, 21 стр. 5', photo_asset: null };
  function at(d, hm) { return d + 'T' + (hm || '19:00') + ':00+03:00'; }
  // Mondays and Wednesdays at 19:00, November to February.
  var days = [];
  for (var t = RealDate.UTC(2026, 10, 1); t < RealDate.UTC(2027, 2, 1); t += 86400000) {
    var wd = new RealDate(t).getUTCDay();
    if (wd === 1 || wd === 3) days.push(new RealDate(t).toISOString().slice(0, 10));
  }

  var sessions = days.map(function (d, i) {
    var s = { id: 's-' + d, starts_at: at(d), duration_minutes: 90, court: court, club_cancelled: false, cancel_note: null, replacements: [], status: null, target: null };
    if (d === '2026-12-16') s.status = 'cancelled_with_makeup';
    return s;
  });
  var slots = [
    { id: 'm-1', starts_at: at('2026-12-15', '20:30'), court: court },
    { id: 'm-2', starts_at: at('2026-12-18', '19:00'), court: court },
    { id: 'm-3', starts_at: at('2026-12-22', '20:30'), court: court }
  ];
  // ?demo=replacement — клуб отменил тренировку в среду, 9 декабря, и предложил две даты замены.
  if (DEMO === 'replacement') sessions.forEach(function (s) {
    if (s.id !== 's-2026-12-09') return;
    s.club_cancelled = true; s.cancel_note = 'Корт на ремонте';
    s.replacements = [slots[1], slots[2]].map(function (x) { return { id: x.id, starts_at: x.starts_at, court: x.court }; });
  });
  function month(prefix, price) {
    var starts = days.filter(function (d) { return d.indexOf(prefix) === 0; });
    return { start: prefix + '-01T00:00:00+03:00', session_ids: starts.map(function (d) { return 's-' + d; }), starts: starts.map(function (d) { return at(d); }), session_price: price, count: starts.length, subtotal: starts.length * price };
  }
  function quote(kind, m) { return { kind: kind, frequency: 2, months: [m], subtotal: m.subtotal, savings: 0, price: m.subtotal }; }
  var nov = quote('next_month', month('2026-11', 3500)), dec = quote('next_month', month('2026-12', 3500)), jan = quote('next_month', month('2027-01', 3500));
  function pass(id, q, paid) {
    return { id: id, kind: q.kind, frequency: 2, months: [q.months[0].start.slice(0, 10)], subtotal: q.subtotal, savings: 0, price: q.price, status: 'paid', created_at: paid, paid_at: paid, quote: q,
      payments: [{ id: 'pay-' + id, pass_id: id, amount: q.price, method: 'sbp', provider: 'transfer', status: 'succeeded', confirmation_url: null, created_at: paid, paid_at: paid }] };
  }
  function msg(id, mine, text, time) {
    return { id: id, player_id: UID, from_player: mine, text: text, topic: null, reply_to: null, photos: [], files: [], created_at: '2026-12-05T' + time + ':00+03:00', edited_at: null };
  }
  var emailCodes = 0;
  var DATA = {
    tennis_me: { id: UID, first_name: 'Анна', last_name: 'Смирнова', email: 'anna@example.com', phone: '+79000000000', avatar_path: null, role: 'player', notify_trainings: true, notify_subscription: true, notify_support: true, remind_day_before: true, remind_two_hours: true, created_at: '2026-09-01T10:00:00Z', level: null },
    tennis_schedule: { sessions: sessions, makeup_slots: slots, paid_months: [{ month: '2026-11-01', frequency: 2 }, { month: '2026-12-01', frequency: 2 }], frequency: 2 },
    tennis_my_passes: [pass('dec', dec, '2026-11-26T12:10:00+03:00'), pass('nov', nov, '2026-10-28T18:20:00+03:00')],
    tennis_quote: jan,
    tennis_transfer_details: { phone: '+7 909 943-88-88', banks: 'Т-Банк, Сбербанк', recipient: 'Tennis ID' },
    tennis_support_history: [
      msg('c1', true, 'Добрый день! В среду, 16-го, не смогу прийти. Отменила запись в расписании.', '09:12'),
      msg('c2', false, 'Здравствуйте, Анна! Видим отмену. Занятие сохранится — отработку можно выбрать до конца декабря.', '09:18'),
      msg('c3', true, 'Отлично! А ракетку можно взять на корте?', '09:20'),
      msg('c4', false, 'Да, ракетки и мячи есть у тренера — просто скажите ему перед тренировкой.', '09:24'),
      msg('c5', true, 'Спасибо!', '09:25')
    ],
    tennis_support_state: { player_read_at: '2026-12-05T09:25:00+03:00', club_read_at: '2026-12-05T09:26:00+03:00', unread: 0 }
  };

  // Панель клуба (?demo=admin и экраны второго шага перед ней): корты, группы, неделя тренировок, игроки, чаты и заявки.
  var dynamic = {};
  // Оплата, как считает tennis.quote_for: декабрь оплачен — к оплате следующий месяц, январь. Сезон продаётся только
  // в первый месяц сезона (январь, июнь, сентябрь), «два месяца» — с 16-го числа: 5 декабря нет ни того, ни другого.
  dynamic.tennis_quote = function (params) {
    return params.p_kind === 'month' || params.p_kind === 'next_month' ? jan : null;
  };
  if (ADMIN) {
    DATA.tennis_me = Object.assign({}, DATA.tennis_me, { first_name: 'Эмиль', last_name: 'Сайфуллин', email: 'admin@example.com', role: 'admin' });
    localStorage.setItem('tennis-last-cabinet', 'club');
    var courts = [
      { id: 'c-vita', name: 'VITASPORT', address: 'Живописная улица, 21к2', short_address: 'Живописная, 21к2', photo_asset: null },
      { id: 'c-kat', name: 'Катукова', address: 'ул. Маршала Катукова, 26', short_address: 'Катукова, 26', photo_asset: null },
      { id: 'c-lod', name: 'Лодочная', address: 'ул. Лодочная, 15 стр. 1А', short_address: 'Лодочная, 15', photo_asset: null }
    ];
    if (FULL) courts.push(
      { id: 'c-long', name: 'Крытый комплекс «Северное Тушино — Олимпийская деревня»', address: 'Химкинский бульвар, 14, корпус 2, строение 1, вход со стороны парка', short_address: 'Химкинский бульвар, 14к2с1', photo_asset: null },
      { id: 'c-z', name: 'Z', address: 'Пр. 1', short_address: 'Пр. 1', photo_asset: null }
    );
    var groups = [
      { id: 'a1f0c2d4-0000-4000-8000-000000000001', title: 'Начинающие 1', court_id: 'c-vita', weekday: 1, starts_at: '19:00:00', duration_minutes: 90, capacity: 6, coach_name: 'Кирилл М.', members: 5 },
      { id: 'b2e1d3c5-0000-4000-8000-000000000002', title: 'Любители', court_id: 'c-kat', weekday: 1, starts_at: '20:30:00', duration_minutes: 90, capacity: 6, coach_name: 'Анна К.', members: 6 },
      { id: 'c3d2e4b6-0000-4000-8000-000000000003', title: 'Дети 7–10', court_id: 'c-lod', weekday: 3, starts_at: '17:00:00', duration_minutes: 60, capacity: 8, coach_name: 'Сергей Д.', members: 7 },
      { id: 'd4c3f5a7-0000-4000-8000-000000000004', title: 'Продвинутые', court_id: 'c-vita', weekday: 3, starts_at: '20:00:00', duration_minutes: 90, capacity: 4, coach_name: 'Кирилл М.', members: 3 },
      { id: 'e5b4a6f8-0000-4000-8000-000000000005', title: 'Утренняя группа', court_id: 'c-kat', weekday: 6, starts_at: '09:00:00', duration_minutes: 90, capacity: 6, coach_name: 'Анна К.', members: 4 },
      { id: 'f6a5b7e9-0000-4000-8000-000000000006', title: 'Начинающие 2', court_id: 'c-lod', weekday: 6, starts_at: '11:00:00', duration_minutes: 90, capacity: 6, coach_name: 'Сергей Д.', members: 6 }
    ];
    if (FULL) groups.push(
      { id: 'a7a7a7a7-0000-4000-8000-000000000007', title: 'Взрослые продолжающие — вечер выходного дня, двойки и тактика', court_id: 'c-long', weekday: 7, starts_at: '18:30:00', duration_minutes: 120, capacity: 10, coach_name: 'Константин Александрович Остроумов-Белогорский', members: 9 },
      { id: 'b8b8b8b8-0000-4000-8000-000000000008', title: 'Утро', court_id: 'c-z', weekday: 2, starts_at: '07:00:00', duration_minutes: 60, capacity: 2, coach_name: '', members: 0 },
      { id: 'c9c9c9c9-0000-4000-8000-000000000009', title: 'Дети 11–14, соревновательная', court_id: 'c-vita', weekday: 4, starts_at: '16:00:00', duration_minutes: 90, capacity: 12, coach_name: 'Сергей Д.', members: 12 },
      { id: 'dadadada-0000-4000-8000-00000000000a', title: 'Обед', court_id: 'c-kat', weekday: 5, starts_at: '13:15:00', duration_minutes: 45, capacity: 4, coach_name: 'Анна К.', members: 1 }
    );
    var adminSessions = [];
    for (var t2 = RealDate.UTC(2026, 10, 2); t2 < RealDate.UTC(2027, 2, 1); t2 += 86400000) {
      var wd2 = new RealDate(t2).getUTCDay() || 7;
      var d2 = new RealDate(t2).toISOString().slice(0, 10);
      groups.forEach(function (g, gi) {
        if (g.weekday !== wd2) return;
        var c = courts.filter(function (x) { return x.id === g.court_id; })[0];
        adminSessions.push({ id: 'as-' + gi + '-' + d2, starts_at: d2 + 'T' + g.starts_at.slice(0, 5) + ':00+03:00', duration_minutes: g.duration_minutes,
          group: { id: g.id, title: g.title, capacity: g.capacity, coach_name: g.coach_name }, court: c,
          club_cancelled: d2 === '2026-12-12' && gi === 5, cancel_note: d2 === '2026-12-12' && gi === 5 ? 'Корт на ремонте' : null, replacement_ids: [], load: Math.min(g.capacity, (g.members || 3) - ((t2 / 86400000) % 3 === 0 ? 1 : 0)) });
      });
    }
    var people = [['Наиля', 'Макухина'], ['Анна', 'Смирнова'], ['Дмитрий', 'Орлов'], ['Мария', 'Ким'], ['Илья', 'Соколов'], ['Ольга', 'Лебедева'], ['Артём', 'Волков'], ['Екатерина', 'Новикова']];
    if (FULL) people = people.concat([['Александра-Виктория', 'Константинопольская-Щедрина'], ['Ли', 'Ван'], ['Jean-Baptiste', 'Delacroix-Montmorency'], ['Евгений', 'Иванов'],
      ['Евгения', 'Иванова'], ['Тимофей', 'Белоусов'], ['Софья', 'Ахмадуллина'], ['Михаил', 'Кузнецов'], ['Полина', 'Зайцева'], ['Григорий', 'Ростиславович-Задунайский'],
      ['Ксения', 'Ершова'], ['Роман', 'Тихонов'], ['Вероника', 'Сидоренко'], ['Даниил', 'Шевченко'], ['Алиса', 'Морозова'], ['Фёдор', 'Ястребов'], ['Ульяна', 'Гончаренко'],
      ['Святослав', 'Ю'], ['Маргарита', 'Пономарёва'], ['Арсений', 'Кравцов'], ['Ярослава', 'Ефимова-Лукьяненко'], ['Ян', 'Ли']]);
    var players0;
    var players = people.map(function (p, i) {
      return { id: '564bf2e0-9a03-4e80-ad22-' + ('00000000000' + i).slice(-12), first_name: p[0], last_name: p[1],
        email: FULL && i === 8 ? 'aleksandra.viktoria.konstantinopolskaya-shchedrina.tennis@example-long-domain.com' : 'player' + i + '@example.com',
        phone: FULL && (i === 9 || i === 20) ? '' : '+79' + ('000000000' + i).slice(-9), avatar_path: null, role: 'player', created_at: '2026-10-0' + (i + 1) + 'T10:00:00Z',
        groups: i === 0 ? [] : [{ id: groups[i % groups.length].id, title: groups[i % groups.length].title, weekday: groups[i % groups.length].weekday, starts_at: groups[i % groups.length].starts_at }],
        paid_until: i % 3 === 0 ? null : '2026-12-31', pending_payment: i === 2, level: ['beginner', 'amateur', 'advanced', null][i % 4] };
    });
    players0 = players[0];
    // Кто в какой группе — один список на группу, из него же группы в карточке игрока: изменения видны с обеих сторон.
    var memberIds = {};
    groups.forEach(function (g, gi) {
      memberIds[g.id] = [];
      for (var k = 0; k < Math.min(g.members || 0, players.length - 1); k++) memberIds[g.id].push(players[1 + ((gi * 3 + k) % (players.length - 1))].id);
      g.members = memberIds[g.id].length;
    });
    function groupRef(g) { return { id: g.id, title: g.title, weekday: g.weekday, starts_at: g.starts_at, joined_on: '2026-10-01' }; }
    players.forEach(function (p) { p.groups = groups.filter(function (g) { return memberIds[g.id].indexOf(p.id) >= 0; }).map(groupRef); });
    // Переписка клуба с каждым игроком — своя, как на сервере: сообщения игрока (from_player) слева, клуба — справа.
    // Тред в списке чатов — последнее сообщение и непрочитанные; прочтение и ответ клуба его меняют.
    var convo = {}, unreadOf = {}, readBy = {};
    function say(i, n, fromPlayer, text, when) {
      var pid = players[i].id;
      (convo[pid] = convo[pid] || []).push({ id: 'cm' + i + '-' + n, player_id: pid, from_player: fromPlayer, text: text, topic: null, reply_to: null, photos: [], files: [], created_at: '2026-12-' + when + ':00+03:00', edited_at: null });
    }
    say(0, 1, true, 'Здравствуйте! Можно в группу для начинающих?', '04T19:30');
    say(0, 2, false, 'Хорошо, скоро добавлю!', '05T09:04');
    say(1, 1, true, 'Добрый день! В среду, 16-го, не смогу прийти. Отменила запись в расписании.', '04T09:12');
    say(1, 2, false, 'Здравствуйте, Анна! Видим отмену. Занятие сохранится — отработку можно выбрать до конца декабря.', '04T09:18');
    say(1, 3, true, 'Отлично! А ракетку можно взять на корте?', '04T09:20');
    say(1, 4, false, 'Да, ракетки и мячи есть у тренера — просто скажите ему перед тренировкой.', '04T09:24');
    say(1, 5, true, 'Добрый день!', '05T08:50');
    say(1, 6, true, 'А в субботу корт открыт?', '05T08:51');
    say(3, 1, false, 'Мария, напоминаем: январь можно оплатить переводом.', '04T18:00');
    say(3, 2, true, 'Спасибо, перевод отправила', '05T08:12');
    say(4, 1, false, 'Илья, в среду корт VITASPORT, как обычно.', '05T07:30');
    say(4, 2, true, 'Буду в среду', '05T07:40');
    unreadOf[players[1].id] = 2; unreadOf[players[3].id] = 1;
    Object.keys(convo).forEach(function (pid) { var l = convo[pid]; readBy[pid] = l[l.length - 1].created_at; });
    function threadsNow(search) {
      var q = String(search || '').toLowerCase();
      return players.filter(function (p) { return convo[p.id] && convo[p.id].length; }).filter(function (p) {
        return !q || (p.first_name + ' ' + p.last_name + ' ' + p.email + ' ' + p.phone).toLowerCase().indexOf(q) >= 0;
      }).map(function (p) {
        var l = convo[p.id], last = l[l.length - 1];
        return { player: { id: p.id, first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone, avatar_path: null }, last: last, last_at: last.created_at, unread: unreadOf[p.id] || 0 };
      }).sort(function (a, b) { return RealDate.parse(b.last_at) - RealDate.parse(a.last_at); });
    }
    Object.assign(DATA, {
      tennis_admin_catalog: { courts: courts, groups: groups },
      tennis_admin_players: players.slice(1),
      tennis_admin_applicants: [{ id: players[0].id, first_name: 'Наиля', last_name: 'Макухина', email: players[0].email, phone: players[0].phone, level: null, created_at: '2026-12-04T10:00:00Z', waiting_since: '2026-12-04T10:00:00Z' }],
      // Ждёт подтверждения клуба: Дмитрий сообщил о переводе за январь.
      tennis_admin_payments: [Object.assign({ id: 'pay-do', pass_id: 'do', player_id: players[2].id, amount: jan.price, method: 'sbp', provider: 'transfer', status: 'pending', confirmation_url: null, created_at: '2026-12-04T18:00:00+03:00', paid_at: null, reported_at: '2026-12-04T18:05:00+03:00' },
        { player: { id: players[2].id, first_name: players[2].first_name, last_name: players[2].last_name, email: players[2].email, phone: players[2].phone, avatar_path: null },
          pass: Object.assign(pass('do', jan, null), { status: 'pending', paid_at: null, payments: [] }) })],
      tennis_trial_requests: [{ id: 'tr1', created_at: '2026-12-05T08:30:00+03:00', name: 'Павел', phone: '+79001112233', for_whom: 'adult', child_age: null, level: 'beginner', base: 'Живописная', preferred: 'Будни вечером', comment: null, status: 'new', status_at: null }],
      // Мария Ким просит тренироваться три раза в неделю вместо двух.
      tennis_admin_frequency_requests: [{ id: 'fq-1', player_id: players[3].id, player_name: 'Мария Ким', from: 2, to: 3, current: 2, status: 'pending', reply: null, created_at: '2026-12-04T12:00:00+03:00', decided_at: null, updated_at: null }],
      tennis_transfer_details: { phone: '+7 909 943-88-88', banks: 'Т-Банк, Сбербанк', recipient: 'Tennis ID' },
      tennis_admin_roster: { members: [], guests: [] }
    });
    // Поиск игроков — как на сервере (tennis_admin_players): имя, фамилия, почта и телефон, без учёта регистра.
    dynamic.tennis_admin_players = function (params) {
      var q = String((params && params.p_search) || '').toLowerCase();
      return players.filter(function (p) { return p.id !== players0.id; }).filter(function (p) {
        return !q || (p.first_name + ' ' + p.last_name + ' ' + p.email + ' ' + p.phone).toLowerCase().indexOf(q) >= 0;
      });
    };
    dynamic.tennis_admin_sessions = function (params) {
      var from = RealDate.parse(params.p_from), to = RealDate.parse(params.p_to);
      return adminSessions.filter(function (s) { var at2 = RealDate.parse(s.starts_at); return at2 >= from && at2 < to; });
    };
    // Состав занятия — столько игроков, сколько мест занято в его карточке.
    dynamic.tennis_admin_roster = function (params) {
      var s = adminSessions.filter(function (x) { return x.id === params.p_session; })[0];
      var n = s ? s.load : 4;
      var ids = s && s.group ? memberIds[s.group.id] || [] : [];
      var who = ids.length ? players.filter(function (p) { return ids.indexOf(p.id) >= 0; }).slice(0, n) : players.slice(1, 1 + n);
      return { members: who.map(function (p) { return { id: p.id, first_name: p.first_name, last_name: p.last_name, phone: p.phone, status: null }; }), guests: [] };
    };
    dynamic.tennis_admin_player = function (params) {
      var p = players.filter(function (x) { return x.id === params.p_player; })[0] || players[0];
      // Его расписание — занятия его групп, оплаченные месяцы — по «оплачен до», как отвечает сервер.
      var mine = adminSessions.filter(function (s) { return s.group && p.groups.some(function (g) { return g.id === s.group.id; }); }).map(function (s) {
        return { id: s.id, starts_at: s.starts_at, duration_minutes: s.duration_minutes, court: s.court, club_cancelled: s.club_cancelled, cancel_note: s.cancel_note, replacements: [], status: null, target: null };
      });
      var perWeek = Math.max(1, p.groups.length);
      var paidMonths = p.paid_until ? [{ month: '2026-11-01', frequency: perWeek }, { month: '2026-12-01', frequency: perWeek }] : [];
      return { profile: Object.assign({}, DATA.tennis_me, p, { role: 'player' }), schedule: { sessions: mine, makeup_slots: [], paid_months: paidMonths, frequency: perWeek }, groups: p.groups, passes: [], payments: [] };
    };
    dynamic.tennis_admin_group = function (params) {
      var g = groups.filter(function (x) { return x.id === params.p_group; })[0] || groups[0];
      return Object.assign({}, g, { members: players.filter(function (p) { return (memberIds[g.id] || []).indexOf(p.id) >= 0; }).map(function (p) { return { id: p.id, first_name: p.first_name, last_name: p.last_name, phone: p.phone, email: p.email, joined_on: '2026-10-01', level: p.level }; }), upcoming: 12 });
    };
    dynamic.tennis_admin_threads = function (params) { return threadsNow(params && params.p_search); };
    dynamic.tennis_support_history = function (params) {
      var l = convo[params.p_player] || [], before = params.p_before ? RealDate.parse(params.p_before) : Infinity;
      return l.filter(function (x) { return RealDate.parse(x.created_at) < before; }).slice(-(params.p_limit || 50));
    };
    dynamic.tennis_support_state = function (params) {
      return { player_read_at: readBy[params.p_player] || null, club_read_at: nowIso(), unread: unreadOf[params.p_player] || 0 };
    };
    dynamic.tennis_support_read = function (params) { unreadOf[params.p_player] = 0; return null; };
    // Изменения клуба сохраняются в демо-данных, как на сервере.
    dynamic.tennis_admin_set_transfer_details = function (params) {
      DATA.tennis_transfer_details = { phone: params.p_phone, banks: params.p_banks, recipient: params.p_recipient };
      return DATA.tennis_transfer_details;
    };
    dynamic.tennis_set_trial_status = function (params) {
      DATA.tennis_trial_requests.forEach(function (r) { if (r.id === params.p_id) { r.status = params.p_status; r.status_at = new RealDate(FakeDate.now()).toISOString(); } });
      return null;
    };
    // Остальные действия клуба — тоже как на сервере: корты и группы, уровень и группы игрока, отмены, отработки и
    // отметки посещения, оплаты, заявки на смену частоты, удаление игрока.
    function nowIso() { return new RealDate(FakeDate.now()).toISOString(); }
    function find(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
    function removeFrom(list, keep) { for (var i = list.length - 1; i >= 0; i--) if (!keep(list[i])) list.splice(i, 1); }
    var made = 0;
    function newId(prefix) { made += 1; return prefix + '-' + made + '-' + Math.floor(FakeDate.now() % 100000); }
    dynamic.tennis_admin_save_court = function (params) {
      var c = params.p_id ? find(courts, params.p_id) : null;
      if (!c) { c = { id: newId('c'), photo_asset: null }; courts.push(c); }
      c.name = params.p_name; c.address = params.p_address; c.short_address = params.p_short_address || params.p_address;
      return c.id;
    };
    dynamic.tennis_admin_archive_courts = function (params) {
      removeFrom(courts, function (c) { return (params.p_courts || []).indexOf(c.id) < 0; });
      return null;
    };
    dynamic.tennis_admin_save_group = function (params) {
      var g = params.p_id ? find(groups, params.p_id) : null;
      if (!g) { g = { id: newId('g'), members: 0 }; groups.push(g); }
      Object.assign(g, { title: params.p_title, court_id: params.p_court, weekday: params.p_weekday, starts_at: String(params.p_starts_at).length === 5 ? params.p_starts_at + ':00' : params.p_starts_at,
        duration_minutes: params.p_duration, capacity: params.p_capacity, coach_name: params.p_coach || '' });
      return g.id;
    };
    dynamic.tennis_admin_archive_groups = function (params) {
      var ids = params.p_groups || [], off = 0;
      adminSessions.forEach(function (x) { if (ids.indexOf(x.group.id) >= 0 && RealDate.parse(x.starts_at) > FakeDate.now() && !x.club_cancelled) { x.club_cancelled = true; x.cancel_note = 'Группа закрыта'; off += 1; } });
      removeFrom(groups, function (g) { return ids.indexOf(g.id) < 0; });
      players.forEach(function (p) { p.groups = p.groups.filter(function (x) { return ids.indexOf(x.id) < 0; }); });
      return { removed: ids.length, called_off: off };
    };
    // Тренировки группы на выбранный срок: по одной в неделю, кроме тех, что уже есть.
    function generate(g, from, to) {
      var c = find(courts, g.court_id), n = 0;
      for (var t3 = RealDate.parse(from + 'T00:00:00Z'); t3 <= RealDate.parse(to + 'T00:00:00Z'); t3 += 86400000) {
        var d3 = new RealDate(t3).toISOString().slice(0, 10), wd3 = new RealDate(t3).getUTCDay() || 7;
        if (wd3 !== g.weekday) continue;
        var id3 = 'as-' + g.id + '-' + d3;
        if (adminSessions.some(function (x) { return x.group.id === g.id && x.starts_at.slice(0, 10) === d3; })) continue;
        adminSessions.push({ id: id3, starts_at: d3 + 'T' + g.starts_at.slice(0, 5) + ':00+03:00', duration_minutes: g.duration_minutes,
          group: { id: g.id, title: g.title, capacity: g.capacity, coach_name: g.coach_name }, court: c, club_cancelled: false, cancel_note: null, replacement_ids: [], load: g.members || 0 });
        n += 1;
      }
      return n;
    }
    dynamic.tennis_admin_generate_sessions = function (params) { var g = find(groups, params.p_group); return g ? generate(g, params.p_from, params.p_to) : 0; };
    dynamic.tennis_admin_generate_all = function (params) {
      return (params.p_groups || groups.map(function (g) { return g.id; })).reduce(function (n, id) { var g = find(groups, id); return n + (g ? generate(g, params.p_from, params.p_to) : 0); }, 0);
    };
    dynamic.tennis_admin_cancel_session = function (params) {
      var x = find(adminSessions, params.p_session);
      if (x) { x.club_cancelled = true; x.cancel_note = params.p_note || null; x.replacement_ids = params.p_replacements || []; }
      return null;
    };
    dynamic.tennis_admin_restore_session = function (params) {
      var x = find(adminSessions, params.p_session);
      if (x) { x.club_cancelled = false; x.cancel_note = null; x.replacement_ids = []; }
      return null;
    };
    dynamic.tennis_admin_cancel_day = function (params) {
      var n = 0;
      adminSessions.forEach(function (x) {
        if (x.starts_at.slice(0, 10) !== params.p_day || x.club_cancelled || (params.p_court && x.court.id !== params.p_court)) return;
        if (RealDate.parse(x.starts_at) <= FakeDate.now()) return;
        x.club_cancelled = true; x.cancel_note = params.p_note || null; n += 1;
      });
      return n;
    };
    // Отметки в составе занятия: кто не придёт, кому предложена или назначена отработка.
    var marks = {};
    function mark(session, player, status) { marks[session + '|' + player] = status; }
    dynamic.tennis_admin_set_absence = function (params) { mark(params.p_session, params.p_player, params.p_status || null); return null; };
    dynamic.tennis_admin_offer_makeups = function (params) { mark(params.p_source, params.p_player, 'cancelled_with_makeup'); return null; };
    dynamic.tennis_admin_book_makeup = function (params) { mark(params.p_source, params.p_player, 'makeup_booked'); return null; };
    var rosterOf = dynamic.tennis_admin_roster;
    dynamic.tennis_admin_roster = function (params) {
      var r = rosterOf(params);
      r.members.forEach(function (m) { var k = params.p_session + '|' + m.id; if (k in marks) m.status = marks[k]; });
      return r;
    };
    dynamic.tennis_admin_set_level = function (params) {
      var p = find(players, params.p_player);
      if (p) p.level = params.p_level || null;
      return null;
    };
    function join(p, g, member) {
      var ids = memberIds[g.id] || (memberIds[g.id] = []);
      var had = ids.indexOf(p.id) >= 0;
      if (member && !had) { ids.push(p.id); p.groups.push(Object.assign(groupRef(g), { joined_on: nowIso().slice(0, 10) })); }
      if (!member && had) { ids.splice(ids.indexOf(p.id), 1); p.groups = p.groups.filter(function (x) { return x.id !== g.id; }); }
      g.members = ids.length;
    }
    dynamic.tennis_admin_set_member = function (params) {
      var p = find(players, params.p_player), g = find(groups, params.p_group);
      if (p && g) join(p, g, params.p_member);
      return null;
    };
    dynamic.tennis_admin_set_members = function (params) {
      var g = find(groups, params.p_group);
      (params.p_players || []).forEach(function (id) { var p = find(players, id); if (p && g) join(p, g, params.p_member); });
      DATA.tennis_admin_applicants = DATA.tennis_admin_applicants.filter(function (a) { return !(params.p_member && (params.p_players || []).indexOf(a.id) >= 0); });
      return null;
    };
    dynamic.tennis_admin_move_member = function (params) {
      var p = find(players, params.p_player), from = find(groups, params.p_from), to = find(groups, params.p_to);
      if (p && from) join(p, from, false);
      if (p && to) join(p, to, true);
      return null;
    };
    dynamic.tennis_admin_confirm_payment = function (params) {
      var pay = find(DATA.tennis_admin_payments, params.p_payment);
      if (pay) {
        pay.status = 'succeeded'; pay.method = params.p_method === 'cash' ? 'cash' : pay.method; pay.paid_at = nowIso(); pay.pass.status = 'paid'; pay.pass.paid_at = pay.paid_at;
        var p = find(players, pay.player_id);
        if (p) { p.pending_payment = false; p.paid_until = '2027-01-31'; }
      }
      return null;
    };
    dynamic.tennis_admin_decide_frequency_request = function (params) {
      var r = find(DATA.tennis_admin_frequency_requests, params.p_id);
      if (r) { r.status = params.p_status; r.reply = params.p_reply || null; r.decided_at = nowIso(); r.updated_at = r.decided_at; }
      return null;
    };
    dynamic.tennis_admin_delete_player = function (params) {
      var gone = find(players, params.p_id);
      if (gone) groups.forEach(function (g) { join(gone, g, false); });
      removeFrom(players, function (p) { return p.id !== params.p_id; });
      delete convo[params.p_id];
      return null;
    };
    dynamic.tennis_delete_trial_request = function (params) {
      removeFrom(DATA.tennis_trial_requests, function (r) { return r.id !== params.p_id; });
      return null;
    };
  }

  // Действия игрока меняют демо-данные, как на сервере: профиль и настройки, отмена и возврат записи, оплата,
  // сообщения в чате.
  dynamic.tennis_update_profile = function (params) {
    DATA.tennis_me = Object.assign({}, DATA.tennis_me, { first_name: params.p_first_name, last_name: params.p_last_name, phone: params.p_phone || null });
    return DATA.tennis_me;
  };
  dynamic.tennis_update_settings = function (params) {
    DATA.tennis_me = Object.assign({}, DATA.tennis_me, params.p_settings || {});
    return DATA.tennis_me;
  };
  dynamic.tennis_set_avatar = function (params) {
    DATA.tennis_me = Object.assign({}, DATA.tennis_me, { avatar_path: params.p_path || null });
    return DATA.tennis_me;
  };
  function setStatus(id, status) {
    DATA.tennis_schedule.sessions.forEach(function (x) { if (x.id === id) x.status = status; });
    return null;
  }
  dynamic.tennis_cancel_session = function (params) { return setStatus(params.p_session, 'cancelled_with_makeup'); };
  dynamic.tennis_restore_session = function (params) { return setStatus(params.p_session, null); };
  var bill = null;
  dynamic.tennis_start_payment = function () {
    bill = { id: 'pay-jan', pass_id: 'jan', amount: jan.price, method: 'sbp', provider: 'transfer', status: 'pending', confirmation_url: null, created_at: new RealDate(FakeDate.now()).toISOString(), paid_at: null, reported_at: null };
    return { pass_id: 'jan', payment: bill, quote: jan };
  };
  dynamic.tennis_report_payment = function () {
    if (bill) bill.reported_at = new RealDate(FakeDate.now()).toISOString();
    return null;
  };
  // Клуб пишет в переписку игрока (p_player), игрок — в свою; правка и удаление находят сообщение там, где оно есть.
  function chatLists() { return ADMIN ? Object.keys(convo).map(function (k) { return convo[k]; }) : [DATA.tennis_support_history]; }
  dynamic.tennis_support_send = function (params) {
    var list = ADMIN ? (convo[params.p_player] = convo[params.p_player] || []) : DATA.tennis_support_history;
    var m = { id: params.p_id, player_id: ADMIN ? params.p_player : UID, from_player: !ADMIN, text: params.p_text, topic: params.p_topic || null, reply_to: params.p_reply_to || null,
      photos: params.p_photos || [], files: params.p_files || [], created_at: new RealDate(FakeDate.now()).toISOString(), edited_at: null };
    list.push(m);
    return m;
  };
  dynamic.tennis_support_edit = function (params) {
    var m = null;
    chatLists().forEach(function (l) { l.forEach(function (x) { if (x.id === params.p_id) m = x; }); });
    if (m) { m.text = params.p_text; m.edited_at = new RealDate(FakeDate.now()).toISOString(); }
    return m;
  };
  dynamic.tennis_support_delete = function (params) {
    chatLists().forEach(function (l) {
      for (var i = l.length - 1; i >= 0; i--) if ((params.p_ids || []).indexOf(l[i].id) >= 0) l.splice(i, 1);
    });
    return null;
  };
  // Отработка, замена и смена частоты — как на сервере.
  function sessionOf(id) { return DATA.tennis_schedule.sessions.filter(function (x) { return x.id === id; })[0]; }
  function slotRef(id) {
    var slot = slots.filter(function (x) { return x.id === id; })[0] || DATA.tennis_schedule.sessions.filter(function (x) { return x.id === id; })[0];
    return slot ? { id: slot.id, starts_at: slot.starts_at, court: slot.court } : null;
  }
  dynamic.tennis_book_makeup = function (params) {
    var x = sessionOf(params.p_source);
    if (x) { x.status = 'makeup_booked'; x.target = slotRef(params.p_target); }
    return null;
  };
  dynamic.tennis_decline_makeup = function (params) { var x = sessionOf(params.p_source); if (x) { x.status = 'makeup_declined'; x.target = null; } return null; };
  dynamic.tennis_cancel_booking = function (params) { var x = sessionOf(params.p_source); if (x) { x.status = 'cancelled_with_makeup'; x.target = null; } return null; };
  dynamic.tennis_choose_replacement = function (params) {
    var x = sessionOf(params.p_source);
    if (x) {
      x.status = params.p_target ? 'replacement_accepted' : params.p_wait ? 'awaiting_replacement' : 'replacement_declined';
      x.target = params.p_target ? slotRef(params.p_target) : null;
    }
    return null;
  };
  dynamic.tennis_request_frequency = function (params) {
    var r = { id: 'fr-me', from: DATA.tennis_schedule.frequency, to: params.p_frequency, status: 'pending', reply: null, created_at: new RealDate(FakeDate.now()).toISOString(), decided_at: null };
    DATA.tennis_me = Object.assign({}, DATA.tennis_me, { frequency_request: r });
    return r;
  };
  dynamic.tennis_cancel_frequency_request = function () {
    DATA.tennis_me = Object.assign({}, DATA.tennis_me, { frequency_request: null });
    return null;
  };
  if (DEMO === 'waiting') DATA.tennis_schedule = { sessions: [], makeup_slots: [], paid_months: [], frequency: 0 };
  dynamic.tennis_account_exists = function (params) { return String(params.p_email || '').indexOf('new') < 0; };

  var realFetch = window.fetch;
  function reply(body, status) {
    return Promise.resolve(new Response(body === undefined ? 'null' : JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
  }
  function authError(status, code, msg) { return reply({ code: status, error_code: code, msg: msg }, status); }
  function signedIn(who) {
    return reply({ access_token: makeToken('aal1'), token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, refresh_token: 'demo', user: who });
  }
  // Вход, регистрация, коды из писем и смена почты — как отвечает сервер авторизации (GoTrue).
  function authReply(url, init) {
    var body = {};
    try { body = JSON.parse((init && init.body) || '{}'); } catch (e) { body = {}; }
    var method = (init && init.method) || 'GET';
    if (url.indexOf('/token?grant_type=refresh_token') >= 0) {
      return reply({ access_token: makeToken(aal === 'aal2' && user.factors && user.factors.length ? 'aal2' : 'aal1'), token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, refresh_token: 'demo', user: user });
    }
    if (url.indexOf('/reauthenticate') >= 0) return reply({});
    if (url.indexOf('/token?grant_type=password') >= 0) {
      if (body.password === 'wrong' || String(body.email).indexOf('new') >= 0) return authError(400, 'invalid_credentials', 'Invalid login credentials');
      return signedIn(user);
    }
    if (url.indexOf('/signup') >= 0) {
      return reply({ id: '00000000-0000-4000-8000-000000000002', aud: 'authenticated', role: '', email: body.email, user_metadata: {}, app_metadata: { provider: 'email' }, identities: [{ id: 'i1', provider: 'email' }], created_at: '2026-12-05T09:41:00Z' });
    }
    if (url.indexOf('/verify') >= 0) {
      if (body.token === '000000') return authError(403, 'otp_expired', 'Token has expired or is invalid');
      if (body.type === 'email_change') {
        emailCodes += 1;
        if (emailCodes < 2) return reply(Object.assign({}, user, { new_email: body.email }));
        user.email = body.email;
        DATA.tennis_me = Object.assign({}, DATA.tennis_me, { email: body.email });
        return signedIn(user);
      }
      if (body.type === 'signup') {
        var fresh = { id: UID, aud: 'authenticated', role: 'authenticated', email: body.email, user_metadata: {}, app_metadata: { provider: 'email' }, created_at: '2026-12-05T09:41:00Z' };
        user = fresh;
        return signedIn(fresh);
      }
      return signedIn(user);
    }
    if (url.indexOf('/user') >= 0 && method === 'PUT') {
      if (body.data) user.user_metadata = Object.assign({}, user.user_metadata, body.data);
      if (body.email) { emailCodes = 0; return reply(Object.assign({}, user, { new_email: body.email })); }
      return reply(user);
    }
    if (url.indexOf('/logout') >= 0) return Promise.resolve(new Response(null, { status: 204 }));
    return reply({});
  }
  // Второй шаг входа: ключ для приложения-аутентификатора (QR-код — узор в формате сервера), проверка кода.
  function demoQr() {
    var n = 33, b = 3, out = '<svg width="' + (n + 8) * b + '" height="' + (n + 8) * b + '"\n     xmlns="http://www.w3.org/2000/svg">\n', seed = 7;
    function finder(x, y) { var dx = x < 7 ? x : x - (n - 7), dy = y < 7 ? y : y - (n - 7); return dx >= 0 && dx < 7 && dy >= 0 && dy < 7 ? (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx > 1 && dx < 5 && dy > 1 && dy < 5)) : null; }
    for (var x = 0; x < n; x++) for (var y = 0; y < n; y++) {
      var on = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7) ? finder(x, y) : (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8) ? false : ((seed = (seed * 1103515245 + 12345) % 2147483648) >> 16) % 2 === 1;
      out += '<rect x="' + (x + 4) * b + '" y="' + (y + 4) * b + '" width="' + b + '" height="' + b + '" style="fill:' + (on ? 'black' : 'white') + ';stroke:none" />\n';
    }
    return out + '</svg>\n';
  }
  function body2(init) { try { return JSON.parse((init && init.body) || '{}'); } catch (e) { return {}; } }
  function factorReply(id, action, method) {
    if (!id && method === 'POST') {
      var secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
      return reply({ id: factor.id, type: 'totp', friendly_name: 'Tennis ID', totp: { qr_code: demoQr(), secret: secret, uri: 'otpauth://totp/Tennis%20ID:' + encodeURIComponent(user.email) + '?algorithm=SHA1&digits=6&issuer=Tennis%20ID&period=30&secret=' + secret } });
    }
    if (action === 'challenge') return reply({ id: '00000000-0000-4000-8000-0000000000c1', type: 'totp', expires_at: Math.floor(NOW / 1000) + 300 });
    if (action === 'verify') {
      if (body2(arguments[3]).code === '000000') return authError(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      user.factors = [factor];
      return reply({ access_token: makeToken('aal2'), token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, refresh_token: 'demo', user: user });
    }
    if (id && method === 'DELETE') user.factors = [];
    return reply({ id: id });
  }
  // Второй шаг по коду из письма — как отвечают tennis_second_step, tennis_pass_second_step, tennis_keep_second_step.
  dynamic.tennis_second_step = function () {
    var app = !!(user.factors && user.factors.length);
    return { method: app ? 'app' : 'email', passed: app ? aal === 'aal2' : aal === 'aal2' || letterPassed };
  };
  dynamic.tennis_pass_second_step = function (params) {
    if (user.factors && user.factors.length) return 'app';
    if (params.p_code === '000000') return 'wrong_code';
    if (params.p_code === '111111') return 'expired';
    letterPassed = true;
    return 'passed';
  };
  dynamic.tennis_keep_second_step = function () { letterPassed = true; return null; };
  // Хранилище фото и файлов из чата — в памяти страницы: загрузка, подписанная ссылка, скачивание. Картинки по
  // подписанной ссылке получают свой локальный адрес (blob:), так что и они не уходят на сервер.
  var stored = {};
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  // Фото переписки браузер грузит сам, тегом <img> по подписанной ссылке, мимо fetch: в демо ссылка ведёт на копию,
  // загруженную в этой вкладке, или на картинку сайта — ни один запрос не уходит на сервер хранения.
  (function () {
    var desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    var own = function (v) {
      var m = /\/storage\/v1\/object\/sign\/([^?]+)/.exec(String(v));
      return m ? stored[decodeURIComponent(m[1])] || BLANK : v;
    };
    Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, get: desc.get, set: function (v) { desc.set.call(this, own(v)); } });
    var setAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      return setAttr.call(this, name, this instanceof HTMLImageElement && name === 'src' ? own(value) : value);
    };
  })();

  // MARK: ?demo=full и ?demo=admin-full — все вариации данных
  if (FULL) {
    var BUCKET = 'tennis-support/';
    var pic = ['./img/wall-schedule.webp', './img/wall-club.webp', './img/wall-membership.webp', './img/wall-chats.webp', './img/wall-profile.webp'];
    function photo(owner, id, n, aspect) {
      var path = owner + '/' + id + '/p' + n + '.jpg';
      stored[BUCKET + path] = pic[n % pic.length];
      return { id: id + '-p' + n, path: path, aspect_ratio: aspect };
    }
    function file(owner, id, name, size) {
      var path = owner + '/' + id + '/' + name;
      stored[BUCKET + path] = BLANK;
      return { id: id + '-f', name: name, size: size, path: path };
    }
    var LONG = 'Добрый вечер! Хотела уточнить несколько моментов по расписанию на январь: во-первых, будут ли тренировки в праздничные дни с 1 по 8 января, во-вторых, можно ли перенести мою группу по средам на более позднее время, хотя бы на 20:30, потому что я не успеваю с работы, и в-третьих, нужна ли справка от врача для детской группы. Спасибо!';
    var URL_TEXT = 'Схема проезда: https://yandex.ru/maps/?text=%D0%A5%D0%B8%D0%BC%D0%BA%D0%B8%D0%BD%D1%81%D0%BA%D0%B8%D0%B9%20%D0%B1%D1%83%D0%BB%D1%8C%D0%B2%D0%B0%D1%80%2014 — вход со стороны парка.';
  }
  if (FULL && !ADMIN) {
    Object.assign(DATA.tennis_me, { first_name: meta.first_name, last_name: meta.last_name, email: 'aleksandra.viktoria.konstantinopolskaya-shchedrina.tennis@example-long-domain.com', level: 'advanced' });
    user.email = DATA.tennis_me.email;
    // Все состояния занятий: пришла, не пришла, отмены, отработки, замены — в прошлом и впереди.
    var byDay = {};
    sessions.forEach(function (x) { byDay[x.starts_at.slice(0, 10)] = x; });
    function ref(id, d, hm) { return { id: id, starts_at: at(d, hm), court: court }; }
    function set(d, change) { if (byDay[d]) Object.assign(byDay[d], change); }
    set('2026-11-02', { status: 'no_show' });
    set('2026-11-04', { status: 'cancelled_late' });
    set('2026-11-09', { status: 'makeup_booked', target: ref('m-nov', '2026-11-13', '20:30') });
    set('2026-11-11', { club_cancelled: true, cancel_note: 'Сильный ветер, корт закрыт', status: 'replacement_accepted', target: ref('r-nov', '2026-11-14', '11:00') });
    set('2026-11-16', { club_cancelled: true, cancel_note: null, status: 'replacement_declined' });
    set('2026-11-18', { status: 'makeup_declined' });
    set('2026-11-25', { status: 'cancelled_with_makeup' });
    set('2026-12-09', { club_cancelled: true, cancel_note: 'Плановый ремонт покрытия на всех кортах комплекса до конца недели, приносим извинения', replacements: [ref('m-2', '2026-12-18', '19:00'), ref('m-3', '2026-12-22', '20:30')] });
    set('2026-12-14', { status: 'makeup_booked', target: ref('m-1', '2026-12-15', '20:30') });
    set('2026-12-21', { club_cancelled: true, cancel_note: 'Турнир клуба', status: 'awaiting_replacement' });
    set('2026-12-23', { status: 'cancelled_late' });
    DATA.tennis_schedule.paid_months = [{ month: '2026-10-01', frequency: 2 }, { month: '2026-11-01', frequency: 2 }, { month: '2026-12-01', frequency: 2 }];
    var oct = quote('next_month', month('2026-10', 3200));
    DATA.tennis_my_passes.push(pass('oct', oct, '2026-09-29T21:05:00+03:00'));
    var me = UID;
    DATA.tennis_support_history = [
      { id: 'f1', player_id: me, from_player: true, text: LONG, topic: { kind: 'training', detail: 'Ср, 9 декабря, 19:00' }, reply_to: null, photos: [], files: [], created_at: '2026-12-01T21:40:00+03:00', edited_at: '2026-12-01T21:42:00+03:00' },
      { id: 'f2', player_id: me, from_player: false, text: 'Здравствуйте! В праздники тренировок нет, с 9 января — по расписанию. Перенос обсудим с тренером, справка для детей нужна.', topic: null, reply_to: { id: 'f1', from_player: true, text: LONG }, photos: [], files: [file(me, 'f2', 'Расписание_тренировок_на_январь_2027_все_группы_и_корты.pdf', 1843200)], created_at: '2026-12-02T10:05:00+03:00', edited_at: null },
      { id: 'f3', player_id: me, from_player: true, text: '', topic: null, reply_to: null, photos: [photo(me, 'f3', 1, 1.5)], files: [], created_at: '2026-12-02T10:20:00+03:00', edited_at: null },
      { id: 'f4', player_id: me, from_player: true, text: 'Вот так выглядит покрытие на третьем корте после дождя', topic: null, reply_to: null, photos: [photo(me, 'f4', 2, 0.75), photo(me, 'f4', 3, 1), photo(me, 'f4', 4, 1.78)], files: [], created_at: '2026-12-02T10:21:00+03:00', edited_at: null },
      { id: 'f5', player_id: me, from_player: false, text: URL_TEXT, topic: null, reply_to: null, photos: [], files: [], created_at: '2026-12-04T18:00:00+03:00', edited_at: null },
      { id: 'f6', player_id: me, from_player: false, text: 'Оплату за январь получили 👍', topic: { kind: 'payment', detail: 'Январь, 14 000 ₽' }, reply_to: null, photos: [], files: [], created_at: '2026-12-05T09:10:00+03:00', edited_at: null },
      { id: 'f7', player_id: me, from_player: true, text: 'Спасибо!!!', topic: null, reply_to: { id: 'f6', from_player: false, text: 'Оплату за январь получили 👍' }, photos: [], files: [], created_at: '2026-12-05T09:12:00+03:00', edited_at: null }
    ];
    DATA.tennis_support_state = { player_read_at: '2026-12-05T09:12:00+03:00', club_read_at: '2026-12-05T09:10:00+03:00', unread: 0 };
  }
  if (FULL && ADMIN) {
    var P = function (i) { return players[i]; };
    var who = function (p) { return { id: p.id, first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone, avatar_path: null }; };
    // Лист ожидания: несколько, с длинным именем и без уровня.
    ['Евгений', 'Тимофей', 'Ярослава'].forEach(function (name, k) {
      var p = players.filter(function (x) { return x.first_name === name; })[0];
      if (!p) return;
      memberIds && Object.keys(memberIds).forEach(function (g) { memberIds[g] = memberIds[g].filter(function (id) { return id !== p.id; }); });
      p.groups = [];
      DATA.tennis_admin_applicants.push({ id: p.id, first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone, level: [null, 'beginner', 'advanced'][k], created_at: '2026-11-1' + k + 'T10:00:00Z', waiting_since: '2026-11-1' + k + 'T10:00:00Z' });
    });
    groups.forEach(function (g) { g.members = memberIds[g.id].length; });
    // Оплаты: ждут проверки и ещё не сообщили о переводе, большие и маленькие суммы.
    [[8, 42000, true], [11, 3500, false], [20, 14000, true]].forEach(function (x, k) {
      var p = P(x[0]);
      if (!p) return;
      p.pending_payment = true;
      DATA.tennis_admin_payments.push(Object.assign({ id: 'pay-f' + k, pass_id: 'pf' + k, player_id: p.id, amount: x[1], method: 'sbp', provider: 'transfer', status: 'pending', confirmation_url: null, created_at: '2026-12-0' + (k + 2) + 'T18:00:00+03:00', paid_at: null, reported_at: x[2] ? '2026-12-0' + (k + 2) + 'T18:05:00+03:00' : null },
        { player: who(p), pass: Object.assign(pass('pf' + k, Object.assign({}, jan, { price: x[1], subtotal: x[1] }), null), { status: 'pending', paid_at: null, payments: [] }) }));
    });
    // Заявки на пробное — во всех статусах, ребёнок с возрастом, длинный комментарий, без удобного времени.
    DATA.tennis_trial_requests.push(
      { id: 'tr2', created_at: '2026-12-04T22:15:00+03:00', name: 'Маргарита Сергеевна Пономарёва-Остроумова', phone: '+79161234567', for_whom: 'child', child_age: 7, level: 'beginner', base: 'Лодочная', preferred: 'Выходные утром, но можно и в будни после 17:00, кроме пятницы', comment: 'Ребёнок занимался полгода в другой школе, хотим попробовать групповые занятия. Есть своя ракетка. Подскажите, нужна ли форма и справка?', status: 'new', status_at: null },
      { id: 'tr3', created_at: '2026-12-03T11:00:00+03:00', name: 'Ли', phone: '+79035550011', for_whom: 'adult', child_age: null, level: 'advanced', base: null, preferred: null, comment: null, status: 'contacted', status_at: '2026-12-03T12:00:00+03:00' },
      { id: 'tr4', created_at: '2026-12-01T09:30:00+03:00', name: 'Роман', phone: '+79265550022', for_whom: 'adult', child_age: null, level: 'amateur', base: 'Живописная', preferred: 'Будни вечером', comment: 'Хочу в пару с женой', status: 'booked', status_at: '2026-12-02T10:00:00+03:00' },
      { id: 'tr5', created_at: '2026-11-28T19:45:00+03:00', name: 'Вероника', phone: '+79995550033', for_whom: 'child', child_age: 12, level: null, base: 'Катукова', preferred: 'Будни днём', comment: null, status: 'declined', status_at: '2026-11-29T10:00:00+03:00' }
    );
    // Смена частоты: ждут решения (и вниз), решённые со ответом.
    DATA.tennis_admin_frequency_requests.push(
      { id: 'fq-2', player_id: P(10) && P(10).id, player_name: 'Jean-Baptiste Delacroix-Montmorency', from: 3, to: 1, current: 3, status: 'pending', reply: null, created_at: '2026-12-05T07:30:00+03:00', decided_at: null, updated_at: null },
      { id: 'fq-3', player_id: P(12) && P(12).id, player_name: 'Евгения Иванова', from: 1, to: 2, current: 2, status: 'done', reply: 'Добавили вторую группу по четвергам', created_at: '2026-11-20T12:00:00+03:00', decided_at: '2026-11-21T12:00:00+03:00', updated_at: '2026-11-21T12:00:00+03:00' },
      { id: 'fq-4', player_id: P(14) && P(14).id, player_name: 'Софья Ахмадуллина', from: 2, to: 3, current: 2, status: 'declined', reply: 'Сейчас нет мест в вечерних группах, напишем, как только освободится', created_at: '2026-11-18T12:00:00+03:00', decided_at: '2026-11-19T12:00:00+03:00', updated_at: '2026-11-19T12:00:00+03:00' }
    );
    // Переписки: длинные, с фото, альбомом, файлом, ответом на сообщение, ссылкой; непрочитанные у нескольких.
    function talk(i, n, fromPlayer, text, when, extra) {
      var p = P(i);
      if (!p) return;
      var m = Object.assign({ id: 'cf' + i + '-' + n, player_id: p.id, from_player: fromPlayer, text: text, topic: null, reply_to: null, photos: [], files: [], created_at: '2026-12-' + when + ':00+03:00', edited_at: null }, extra || {});
      (convo[p.id] = convo[p.id] || []).push(m);
      readBy[p.id] = m.created_at;
    }
    talk(8, 1, true, LONG, '04T21:40', { topic: { kind: 'training', detail: 'Ср, 9 декабря, 20:00' } });
    talk(8, 2, false, 'Здравствуйте! В праздники тренировок нет, справка нужна.', '05T08:00', { files: [file(P(8).id, 'cf8-2', 'Расписание_тренировок_на_январь_2027_все_группы_и_корты.pdf', 1843200)] });
    talk(8, 3, true, '', '05T08:30', { photos: [photo(P(8).id, 'cf8-3', 1, 1.5), photo(P(8).id, 'cf8-3', 2, 0.75), photo(P(8).id, 'cf8-3', 3, 1)] });
    talk(8, 4, true, 'Это наша справка и форма, подойдёт?', '05T08:31', { reply_to: { id: 'cf8-2', from_player: false, text: 'Здравствуйте! В праздники тренировок нет, справка нужна.' } });
    unreadOf[P(8).id] = 12;
    talk(10, 1, true, URL_TEXT, '05T07:10');
    unreadOf[P(10) && P(10).id] = 1;
    talk(9, 1, false, 'Ли, добрый день! Пришлите, пожалуйста, телефон для связи — в профиле его нет.', '03T12:00');
    talk(9, 2, true, '👍', '03T12:30', { photos: [photo(P(9).id, 'cf9-2', 4, 1.78)] });
    talk(11, 1, true, 'Оплатил', '01T10:00', { topic: { kind: 'payment', detail: 'Январь, 3 500 ₽' }, edited_at: '2026-12-01T10:01:00+03:00' });
    unreadOf[P(11) && P(11).id] = 150;
    // Составы занятий: пришли, не пришли, отмены, отработки — и гости на отработке из других групп.
    var plainRoster = dynamic.tennis_admin_roster;
    dynamic.tennis_admin_roster = function (params) {
      var r = plainRoster(params);
      var statuses = [null, 'no_show', 'cancelled_with_makeup', null, 'cancelled_late', 'makeup_booked', 'replacement_declined', null, 'awaiting_replacement'];
      r.members.forEach(function (m, k) { if (m.status === null) m.status = statuses[k % statuses.length]; });
      var inGroup = r.members.map(function (m) { return m.id; });
      // Гости — из других групп: тот, кто в этой группе, гостем в ней не бывает.
      r.guests = r.guests.concat([P(15), P(16), P(17), P(18)].filter(function (p) { return p && inGroup.indexOf(p.id) < 0; }).slice(0, 2).map(function (p) { return { id: p.id, first_name: p.first_name, last_name: p.last_name, phone: p.phone, status: null }; }));
      return r;
    };
    // Больше отмен клубом и полных занятий в неделях вокруг сегодняшней.
    adminSessions.forEach(function (x, k) {
      var d = x.starts_at.slice(0, 10);
      if (d === '2026-12-03' || d === '2026-12-10') { x.club_cancelled = true; x.cancel_note = 'Корт на ремонте — покрытие меняют, вернёмся через неделю'; }
      if (k % 5 === 0) x.load = x.group.capacity;
    });
  }
  function storageReply(url, init) {
    var m = url.match(/\/storage\/v1\/object\/(sign\/|authenticated\/|list\/)?([^?]+)/);
    var kind = m ? m[1] || '' : '';
    var key = m ? decodeURIComponent(m[2]) : '';
    var method = (init && init.method) || 'GET';
    if (!kind && method === 'POST') {
      var body = init.body;
      var blob = body instanceof Blob ? body : body && body.get ? body.get('') || body.get('file') : null;
      stored[key] = blob ? URL.createObjectURL(blob) : BLANK;
      var sent = reply({ Key: key, Id: key });
      return SLOW_PHOTOS && SLOW_PHOTOS !== 'fail' ? new Promise(function (r) { setTimeout(function () { r(sent); }, Number(SLOW_PHOTOS) || 0); }) : sent;
    }
    if (kind === 'sign/') return reply({ signedURL: '/object/sign/' + key + '?token=demo' });
    if (kind === 'authenticated/' || (!kind && method === 'GET')) {
      return stored[key] ? realFetch(stored[key]) : reply({ error: 'not_found', message: 'Object not found' }, 404);
    }
    // Список папки и удаление — как у сервера: файлы верхнего уровня с id, вложенные папки с id: null.
    if (kind === 'list/') {
      var q = {};
      try { q = JSON.parse((init && init.body) || '{}'); } catch (e) { q = {}; }
      var base = key + '/' + (q.prefix ? q.prefix.replace(/\/$/, '') + '/' : '');
      var seen = {}, out = [];
      Object.keys(stored).forEach(function (k) {
        if (k.indexOf(base) !== 0) return;
        var rest = k.slice(base.length), slash = rest.indexOf('/');
        var name = slash < 0 ? rest : rest.slice(0, slash);
        if (seen[name] || (q.search && name.indexOf(q.search) < 0)) return;
        seen[name] = true;
        out.push({ name: name, id: slash < 0 ? k : null });
      });
      var from = q.offset || 0;
      return reply(out.slice(from, from + (q.limit || 100)));
    }
    if (method === 'DELETE') {
      var gone = [];
      try { gone = JSON.parse((init && init.body) || '{}').prefixes || []; } catch (e) { gone = []; }
      return reply(gone.filter(function (p) { var had = (key + '/' + p) in stored; delete stored[key + '/' + p]; return had; }).map(function (p) { return { name: p }; }));
    }
    return reply({});
  }
  var srcSetter = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    enumerable: srcSetter.enumerable,
    get: function () { return srcSetter.get.call(this); },
    set: function (value) {
      var m = String(value).match(/api\.tennis-id\.ru\/storage\/v1\/object\/sign\/([^?]+)/);
      var to = m ? stored[decodeURIComponent(m[1])] || BLANK : value;
      if (!m || !SLOW_PHOTOS) return srcSetter.set.call(this, to);
      if (SLOW_PHOTOS === 'fail') return srcSetter.set.call(this, 'data:image/png;base64,AAAA');
      var img = this;
      setTimeout(function () { srcSetter.set.call(img, to); }, Number(SLOW_PHOTOS) || 0);
    }
  });

  // ?slow=<мс> — так долго отвечает сервер (по умолчанию: клуб 120 мс, игрок сразу); ?slowphotos=<мс> — так долго
  // грузятся фото, ?slowphotos=fail — фото не загружаются. Для проверок того, что показывает кабинет, пока ждёт.
  var SLOW = new URLSearchParams(location.search).get('slow');
  SLOW = SLOW === null ? null : Number(SLOW) || 0;
  var SLOW_PHOTOS = new URLSearchParams(location.search).get('slowphotos');
  // ?slowrpc=tennis_support_read:2000 — один вызов отвечает и действует с задержкой (гонки ответов в проверках).
  var SLOW_RPC = (new URLSearchParams(location.search).get('slowrpc') || '').split(':');
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input.url;
    if (url.indexOf('api.tennis-id.ru') < 0) return realFetch.apply(this, arguments);
    // Нет сети (режим «офлайн» браузера, `context.setOffline` в проверках): как настоящий сервер — запрос не доходит.
    if (DEMO === 'unreachable' || navigator.onLine === false) return Promise.reject(new TypeError('Failed to fetch'));
    if (url.indexOf('/auth/v1/health') >= 0) return reply({});
    if (url.indexOf('/storage/v1/') >= 0) return storageReply(url, init);
    if (url.indexOf('/auth/v1/user') >= 0 && (!init || !init.method || init.method === 'GET')) return reply(user);
    if (/\/auth\/v1\/(token\?grant_type=(password|refresh_token)|signup|verify|recover|resend|user|logout|reauthenticate)/.test(url)) return authReply(url, init);
    var f = url.match(/\/auth\/v1\/factors(?:\/([^/?]+)(?:\/(challenge|verify))?)?/);
    if (f) return factorReply(f[1], f[2], (init && init.method) || 'GET', init);
    var m = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m) {
      var params = {};
      try { params = JSON.parse((init && init.body) || '{}'); } catch (e) { params = {}; }
      var wait = SLOW_RPC[0] === m[1] ? Number(SLOW_RPC[1]) || 0 : SLOW !== null ? SLOW : ADMIN ? 120 : 0;
      var delay = new Promise(function (r) { setTimeout(r, wait); });
      if (DEMO === 'down') return delay.then(function () { return reply({ code: 'PGRST000', message: 'Service unavailable' }, 503); });
      if (m[1] in dynamic) return delay.then(function () { return reply(dynamic[m[1]](params)); });
      if (m[1] in DATA) return delay.then(function () { return reply(DATA[m[1]]); });
      return reply(null);
    }
    return reply({}, 200);
  };
  function FakeSocket() { this.readyState = 0; }
  FakeSocket.prototype.send = function () {}; FakeSocket.prototype.close = function () {};
  FakeSocket.prototype.addEventListener = function () {}; FakeSocket.prototype.removeEventListener = function () {};
  FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
  window.WebSocket = FakeSocket;

  // Как снимается страница (?shot= в адресе кабинета):
  //   phone   — кабинет, открытый с экрана «Домой» на iPhone: сверху строка состояния (9:41, сеть, Wi-Fi,
  //             заряд), снизу полоска «Домой»; рамку и Dynamic Island рисует сам сайт;
  //   desktop — кабинет в окне браузера на компьютере, рамку рисует сам сайт;
  //   cutout  — как phone, но без фона и строки состояния: из страницы вырезаются карточки с прозрачными краями.
  var shot = new URLSearchParams(location.search).get('shot') || 'none';
  var css = '';
  var bar = '';
  if (shot === 'phone') {
    css = '.statusbar{position:fixed;z-index:9999;top:0;left:0;right:0;height:54px;display:flex;align-items:center;justify-content:space-between;padding:4px 34px 0 52px;color:#fff;pointer-events:none;font:600 17px/1 -apple-system,"SF Pro Text",var(--sans);letter-spacing:-.01em}' +
      '.statusbar i{display:flex;align-items:center;gap:7px}' +
      '.homebar{position:fixed;z-index:9999;left:50%;bottom:8px;width:146px;height:5px;margin-left:-73px;border-radius:3px;background:#fff;pointer-events:none}';
    bar = '<div class="statusbar"><span>9:41</span><i>' +
      '<svg width="19" height="12" viewBox="0 0 19 12"><rect x="0" y="8" width="3.2" height="4" rx="1" fill="#fff"/><rect x="5" y="5.5" width="3.2" height="6.5" rx="1" fill="#fff"/><rect x="10" y="3" width="3.2" height="9" rx="1" fill="#fff"/><rect x="15" y="0" width="3.2" height="12" rx="1" fill="#fff"/></svg>' +
      '<svg width="17" height="12" viewBox="0 0 17 12"><path d="M8.5 2.3c2.4 0 4.6.9 6.3 2.5l1.2-1.2A10.6 10.6 0 0 0 8.5.6 10.6 10.6 0 0 0 1 3.6l1.2 1.2a9 9 0 0 1 6.3-2.5Z" fill="#fff"/><path d="M8.5 5.6c1.5 0 2.9.6 3.9 1.5l1.2-1.2a7.2 7.2 0 0 0-10.2 0l1.2 1.2c1-.9 2.4-1.5 3.9-1.5Z" fill="#fff"/><path d="M8.5 8.9c.6 0 1.1.2 1.5.6L8.5 11 7 9.5c.4-.4.9-.6 1.5-.6Z" fill="#fff"/></svg>' +
      '<svg width="28" height="13" viewBox="0 0 28 13"><rect x=".5" y=".5" width="24" height="12" rx="3.8" fill="none" stroke="#fff" stroke-opacity=".4"/><rect x="2" y="2" width="21" height="9" rx="2.5" fill="#fff"/><path d="M26 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" fill="#fff" fill-opacity=".45"/></svg>' +
      '</i></div><div class="homebar"></div>';
  } else if (shot === 'cutout') {
    css = 'html,body,#app,.shell,.shell__main{background:transparent!important}.wall,.tabbar{display:none!important}' +
      '.session,.membership{background:#151515!important}';  // карточки на сайте лежат поверх фото: без просвета
  }
  document.addEventListener('DOMContentLoaded', function () {
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    if (bar) document.body.insertAdjacentHTML('beforeend', bar);
  });
})();
