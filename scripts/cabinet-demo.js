// Демо-данные для scripts/cabinet-screens.mjs: вставляется в cabinet/index.html перед кодом кабинета.
// Подменяет часы, сессию, fetch и WebSocket: ни один запрос не уходит на сервер, в базе ничего не появляется.
// Игрок в группе пн/ср 19:00 на Живописной, декабрь оплачен, 16-е отменено заранее и ждёт отработки.
(function () {
  var NOW = Date.parse('2026-12-05T09:41:00+03:00');
  var RealDate = Date, shift = NOW - RealDate.now();
  function FakeDate() {
    var a = Array.prototype.slice.call(arguments);
    if (!a.length) return new RealDate(RealDate.now() + shift);
    return new (Function.prototype.bind.apply(RealDate, [null].concat(a)))();
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = function () { return RealDate.now() + shift; };
  FakeDate.UTC = RealDate.UTC; FakeDate.parse = RealDate.parse;
  window.Date = FakeDate;

  // ?demo=admin — панель клуба; ?demo=admin-code — перед ней экран «Код подтверждения» (любые 6 цифр подходят);
  // ?demo=admin-setup — экран подключения приложения-аутентификатора.
  var DEMO = new URLSearchParams(location.search).get('demo');
  var ADMIN = DEMO === 'admin' || DEMO === 'admin-code' || DEMO === 'admin-setup';
  var UID = '00000000-0000-4000-8000-000000000001';
  var meta = { first_name: 'Анна', last_name: 'Смирнова' };
  var user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'anna@example.com', user_metadata: meta, app_metadata: { provider: 'email' }, created_at: '2026-09-01T10:00:00Z' };
  var factor = { id: '00000000-0000-4000-8000-0000000000f1', friendly_name: 'Tennis ID', factor_type: 'totp', status: 'verified', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
  if (DEMO === 'admin' || DEMO === 'admin-code') user.factors = [factor];
  function b64(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
  var exp = Math.floor(NOW / 1000) + 86400 * 365;
  // Панель клуба открывается только после второго шага входа: у токена администратора aal2, у остальных aal1.
  function makeToken(aal) {
    return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, exp: exp, role: 'authenticated', email: user.email, user_metadata: meta, aal: aal, amr: [{ method: 'password', timestamp: Math.floor(NOW / 1000) }] }) + '.c2ln';
  }
  var token = makeToken(DEMO === 'admin' ? 'aal2' : 'aal1');
  // ?demo=signin — экран входа: без сессии.
  if (new URLSearchParams(location.search).get('demo') === 'signin') localStorage.removeItem('tennis-id-auth');
  else localStorage.setItem('tennis-id-auth', JSON.stringify({ access_token: token, token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, refresh_token: 'demo', user: user }));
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
    var groups = [
      { id: 'a1f0c2d4-0000-4000-8000-000000000001', title: 'Начинающие 1', court_id: 'c-vita', weekday: 1, starts_at: '19:00:00', duration_minutes: 90, capacity: 6, coach_name: 'Кирилл М.', members: 5 },
      { id: 'b2e1d3c5-0000-4000-8000-000000000002', title: 'Любители', court_id: 'c-kat', weekday: 1, starts_at: '20:30:00', duration_minutes: 90, capacity: 6, coach_name: 'Анна К.', members: 6 },
      { id: 'c3d2e4b6-0000-4000-8000-000000000003', title: 'Дети 7–10', court_id: 'c-lod', weekday: 3, starts_at: '17:00:00', duration_minutes: 60, capacity: 8, coach_name: 'Сергей Д.', members: 7 },
      { id: 'd4c3f5a7-0000-4000-8000-000000000004', title: 'Продвинутые', court_id: 'c-vita', weekday: 3, starts_at: '20:00:00', duration_minutes: 90, capacity: 4, coach_name: 'Кирилл М.', members: 3 },
      { id: 'e5b4a6f8-0000-4000-8000-000000000005', title: 'Утренняя группа', court_id: 'c-kat', weekday: 6, starts_at: '09:00:00', duration_minutes: 90, capacity: 6, coach_name: 'Анна К.', members: 4 },
      { id: 'f6a5b7e9-0000-4000-8000-000000000006', title: 'Начинающие 2', court_id: 'c-lod', weekday: 6, starts_at: '11:00:00', duration_minutes: 90, capacity: 6, coach_name: 'Сергей Д.', members: 6 }
    ];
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
    var players = people.map(function (p, i) {
      return { id: '564bf2e0-9a03-4e80-ad22-00000000000' + i, first_name: p[0], last_name: p[1], email: 'player' + i + '@example.com', phone: '+7900000000' + i, avatar_path: null, role: 'player', created_at: '2026-10-0' + (i + 1) + 'T10:00:00Z',
        groups: i === 0 ? [] : [{ id: groups[i % groups.length].id, title: groups[i % groups.length].title, weekday: groups[i % groups.length].weekday, starts_at: groups[i % groups.length].starts_at }],
        paid_until: i % 3 === 0 ? null : '2026-12-31', pending_payment: i === 2, level: ['beginner', 'amateur', 'advanced', null][i % 4] };
    });
    function thread(i, text, mine, time, unread) {
      var p = players[i];
      return { player: { id: p.id, first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone, avatar_path: null },
        last: { id: 'tm' + i, player_id: p.id, from_player: !mine, text: text, topic: null, reply_to: null, photos: [], files: [], created_at: '2026-12-05T' + time + ':00+03:00', edited_at: null },
        last_at: '2026-12-05T' + time + ':00+03:00', unread: unread };
    }
    Object.assign(DATA, {
      tennis_admin_catalog: { courts: courts, groups: groups },
      tennis_admin_threads: [thread(0, 'Хорошо, скоро добавлю!', true, '09:04', 0), thread(1, 'А в субботу корт открыт?', false, '08:51', 2), thread(3, 'Спасибо, перевод отправила', false, '08:12', 1), thread(4, 'Буду в среду', false, '07:40', 0)],
      tennis_admin_players: players.slice(1),
      tennis_admin_applicants: [{ id: players[0].id, first_name: 'Наиля', last_name: 'Макухина', email: players[0].email, phone: players[0].phone, level: null, created_at: '2026-12-04T10:00:00Z', waiting_since: '2026-12-04T10:00:00Z' }],
      tennis_admin_payments: [],
      tennis_trial_requests: [{ id: 'tr1', created_at: '2026-12-05T08:30:00+03:00', name: 'Павел', phone: '+79001112233', for_whom: 'adult', child_age: null, level: 'beginner', base: 'Живописная', preferred: 'Будни вечером', comment: null, status: 'new', status_at: null }],
      tennis_admin_frequency_requests: [],
      tennis_transfer_details: { phone: '+7 909 943-88-88', banks: 'Т-Банк, Сбербанк', recipient: 'Tennis ID' },
      tennis_admin_roster: { members: [], guests: [] }
    });
    dynamic.tennis_admin_sessions = function (params) {
      var from = RealDate.parse(params.p_from), to = RealDate.parse(params.p_to);
      return adminSessions.filter(function (s) { var at2 = RealDate.parse(s.starts_at); return at2 >= from && at2 < to; });
    };
    // Состав занятия — столько игроков, сколько мест занято в его карточке.
    dynamic.tennis_admin_roster = function (params) {
      var s = adminSessions.filter(function (x) { return x.id === params.p_session; })[0];
      var n = s ? s.load : 4;
      return { members: players.slice(1, 1 + n).map(function (p) { return { id: p.id, first_name: p.first_name, last_name: p.last_name, phone: p.phone, status: null }; }), guests: [] };
    };
    dynamic.tennis_admin_player = function (params) {
      var p = players.filter(function (x) { return x.id === params.p_player; })[0] || players[0];
      return { profile: Object.assign({}, DATA.tennis_me, p, { role: 'player' }), schedule: { sessions: [], makeup_slots: [], paid_months: [], frequency: 2 }, groups: p.groups, passes: [], payments: [] };
    };
    dynamic.tennis_admin_group = function (params) {
      var g = groups.filter(function (x) { return x.id === params.p_group; })[0] || groups[0];
      return Object.assign({}, g, { members: players.slice(1, 1 + (g.members || 3)).map(function (p) { return { id: p.id, first_name: p.first_name, last_name: p.last_name, phone: p.phone, email: p.email, joined_on: '2026-10-01', level: p.level }; }), upcoming: 12 });
    };
    dynamic.tennis_support_history = function () { return DATA.tennis_support_history.map(function (m) { return Object.assign({}, m, { from_player: !m.from_player }); }); };
  }

  var realFetch = window.fetch;
  function reply(body, status) {
    return Promise.resolve(new Response(body === undefined ? 'null' : JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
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
  function factorReply(id, action, method) {
    if (!id && method === 'POST') {
      var secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
      return reply({ id: factor.id, type: 'totp', friendly_name: 'Tennis ID', totp: { qr_code: demoQr(), secret: secret, uri: 'otpauth://totp/Tennis%20ID:' + encodeURIComponent(user.email) + '?algorithm=SHA1&digits=6&issuer=Tennis%20ID&period=30&secret=' + secret } });
    }
    if (action === 'challenge') return reply({ id: '00000000-0000-4000-8000-0000000000c1', type: 'totp', expires_at: Math.floor(NOW / 1000) + 300 });
    if (action === 'verify') {
      user.factors = [factor];
      return reply({ access_token: makeToken('aal2'), token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, refresh_token: 'demo', user: user });
    }
    return reply({ id: id });
  }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input.url;
    if (url.indexOf('api.tennis-id.ru') < 0) return realFetch.apply(this, arguments);
    if (url.indexOf('/auth/v1/health') >= 0) return reply({});
    if (url.indexOf('/auth/v1/user') >= 0) return reply(user);
    var f = url.match(/\/auth\/v1\/factors(?:\/([^/?]+)(?:\/(challenge|verify))?)?/);
    if (f) return factorReply(f[1], f[2], (init && init.method) || 'GET');
    var m = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m) {
      var params = {};
      try { params = JSON.parse((init && init.body) || '{}'); } catch (e) { params = {}; }
      var delay = new Promise(function (r) { setTimeout(r, ADMIN ? 120 : 0); });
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
  //             заряд), снизу полоска «Домой», отступы — как у iPhone 17 Pro Max (62 и 34 pt); рамку и Dynamic
  //             Island рисует сам сайт;
  //   desktop — кабинет в окне браузера на компьютере, рамку рисует сам сайт;
  //   cutout  — как phone, но без фона и строки состояния: из страницы вырезаются карточки с прозрачными краями.
  var shot = new URLSearchParams(location.search).get('shot') || 'none';
  var css = '';
  var bar = '';
  if (shot === 'phone') {
    css = ':root{--safe-top:62px!important;--safe-bottom:34px!important}' +
      '.statusbar{position:fixed;z-index:9999;top:0;left:0;right:0;height:54px;display:flex;align-items:center;justify-content:space-between;padding:4px 34px 0 52px;color:#fff;pointer-events:none;font:600 17px/1 -apple-system,"SF Pro Text",var(--sans);letter-spacing:-.01em}' +
      '.statusbar i{display:flex;align-items:center;gap:7px}' +
      '.homebar{position:fixed;z-index:9999;left:50%;bottom:8px;width:146px;height:5px;margin-left:-73px;border-radius:3px;background:#fff;pointer-events:none}';
    bar = '<div class="statusbar"><span>9:41</span><i>' +
      '<svg width="19" height="12" viewBox="0 0 19 12"><rect x="0" y="8" width="3.2" height="4" rx="1" fill="#fff"/><rect x="5" y="5.5" width="3.2" height="6.5" rx="1" fill="#fff"/><rect x="10" y="3" width="3.2" height="9" rx="1" fill="#fff"/><rect x="15" y="0" width="3.2" height="12" rx="1" fill="#fff"/></svg>' +
      '<svg width="17" height="12" viewBox="0 0 17 12"><path d="M8.5 2.3c2.4 0 4.6.9 6.3 2.5l1.2-1.2A10.6 10.6 0 0 0 8.5.6 10.6 10.6 0 0 0 1 3.6l1.2 1.2a9 9 0 0 1 6.3-2.5Z" fill="#fff"/><path d="M8.5 5.6c1.5 0 2.9.6 3.9 1.5l1.2-1.2a7.2 7.2 0 0 0-10.2 0l1.2 1.2c1-.9 2.4-1.5 3.9-1.5Z" fill="#fff"/><path d="M8.5 8.9c.6 0 1.1.2 1.5.6L8.5 11 7 9.5c.4-.4.9-.6 1.5-.6Z" fill="#fff"/></svg>' +
      '<svg width="28" height="13" viewBox="0 0 28 13"><rect x=".5" y=".5" width="24" height="12" rx="3.8" fill="none" stroke="#fff" stroke-opacity=".4"/><rect x="2" y="2" width="21" height="9" rx="2.5" fill="#fff"/><path d="M26 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" fill="#fff" fill-opacity=".45"/></svg>' +
      '</i></div><div class="homebar"></div>';
  } else if (shot === 'cutout') {
    css = ':root{--safe-top:0px!important;--safe-bottom:0px!important}' +
      'html,body,#app,.shell,.shell__main{background:transparent!important}.wall,.tabbar{display:none!important}' +
      '.session,.membership{background:#151515!important}';  // карточки на сайте лежат поверх фото: без просвета
  } else {
    css = ':root{--safe-top:0px!important;--safe-bottom:0px!important}';
  }
  document.addEventListener('DOMContentLoaded', function () {
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    if (bar) document.body.insertAdjacentHTML('beforeend', bar);
  });
})();
