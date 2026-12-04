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

  var UID = '00000000-0000-4000-8000-000000000001';
  var meta = { first_name: 'Анна', last_name: 'Смирнова' };
  var user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'anna@example.com', user_metadata: meta, app_metadata: { provider: 'email' }, created_at: '2026-09-01T10:00:00Z' };
  function b64(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
  var exp = Math.floor(NOW / 1000) + 86400 * 365;
  var token = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, exp: exp, role: 'authenticated', email: user.email, user_metadata: meta }) + '.c2ln';
  localStorage.setItem('tennis-id-auth', JSON.stringify({ access_token: token, token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, refresh_token: 'demo', user: user }));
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

  var realFetch = window.fetch;
  function reply(body, status) {
    return Promise.resolve(new Response(body === undefined ? 'null' : JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
  }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input.url;
    if (url.indexOf('supabase.co') < 0 && url.indexOf('api.tennis-id.ru') < 0) return realFetch.apply(this, arguments);
    if (url.indexOf('/auth/v1/health') >= 0) return reply({});
    if (url.indexOf('/auth/v1/user') >= 0) return reply(user);
    var m = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m) {
      if (m[1] in DATA) return reply(DATA[m[1]]);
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
  //   phone   — кабинет в браузере телефона: сверху адресная строка tennis-id.ru/cabinet, без строки состояния;
  //   desktop — кабинет в окне браузера на компьютере, рамку окна рисует сам сайт;
  //   cutout  — как phone, но без фона и адресной строки: из страницы вырезаются карточки с прозрачными краями.
  var shot = new URLSearchParams(location.search).get('shot') || 'phone';
  var css = '';
  var bar = '';
  if (shot === 'phone') {
    css = ':root{--safe-top:58px!important;--safe-bottom:0px!important}' +
      '.urlbar{position:fixed;z-index:9999;top:0;left:0;right:0;height:58px;display:flex;align-items:center;padding:6px 14px 0;background:rgba(12,12,11,.94);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:0 1px 0 rgba(245,244,240,.08);pointer-events:none}' +
      '.urlbar div{flex:1;height:38px;display:flex;align-items:center;justify-content:center;gap:7px;border-radius:19px;background:rgba(245,244,240,.1);color:#f5f4f0;font:500 15px/1 var(--sans);letter-spacing:0}' +
      '.urlbar span{color:rgba(245,244,240,.55)}';
    bar = '<div><svg width="11" height="14" viewBox="0 0 11 14" aria-hidden="true"><rect x="0" y="6" width="11" height="8" rx="2" fill="rgba(245,244,240,.7)"/><path d="M2.6 6.5V4.4a2.9 2.9 0 0 1 5.8 0v2.1" fill="none" stroke="rgba(245,244,240,.7)" stroke-width="1.6"/></svg><b style="font-weight:inherit">tennis-id.ru<span>/cabinet</span></b></div>';
  } else if (shot === 'cutout') {
    css = ':root{--safe-top:0px!important;--safe-bottom:0px!important}' +
      'html,body,#app,.shell,.shell__main{background:transparent!important}.wall,.tabbar{display:none!important}' +
      '.session,.membership{background:#151515!important}';  // карточки на сайте лежат поверх фото: без просвета
  } else {
    css = ':root{--safe-top:0px!important;--safe-bottom:0px!important}';
  }
  document.addEventListener('DOMContentLoaded', function () {
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    if (bar) { var b = document.createElement('div'); b.className = 'urlbar'; b.innerHTML = bar; document.body.appendChild(b); }
  });
})();
