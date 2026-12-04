// Демо-данные для scripts/cabinet-screens.mjs: вставляется в cabinet/index.html перед кодом кабинета.
// Подменяет часы, сессию, fetch и WebSocket: ни один запрос не уходит на сервер, в базе ничего не появляется.
// Игрок в группе пн/ср 19:00 на Живописной, декабрь оплачен, 16-е отменено заранее и ждёт отработки.
(function () {
  var NOW = Date.parse('2026-12-07T09:41:00+03:00');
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
    return { id: id, player_id: UID, from_player: mine, text: text, topic: null, reply_to: null, photos: [], files: [], created_at: '2026-12-07T' + time + ':00+03:00', edited_at: null };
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
    tennis_support_state: { player_read_at: '2026-12-07T09:25:00+03:00', club_read_at: '2026-12-07T09:26:00+03:00', unread: 0 }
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

  // As a phone with the cabinet on its home screen: the status bar over the top 62 pt, the home bar under 34.
  // Размеры и места значков — как на прежних снимках экрана iPhone (в pt): время с 61, значки 313–399.
  var css = ':root{--safe-top:62px!important;--safe-bottom:34px!important}' +
    '.sbar{position:fixed;z-index:9999;top:0;left:0;right:0;height:62px;display:flex;align-items:center;justify-content:space-between;padding:2px 41px 0 60px;pointer-events:none;color:#fff;font:500 17px/1 -apple-system,"SF Pro Text",system-ui;letter-spacing:-.2px}' +
    '.sbar i{display:flex;gap:8px;align-items:center}';
  var svg = '<svg width="21" height="13.3" viewBox="0 0 21 13.3"><rect x="0" y="7.3" width="3.3" height="6" rx="1" fill="#fff"/><rect x="5.9" y="5.3" width="3.3" height="8" rx="1" fill="#fff"/><rect x="11.8" y="2.6" width="3.3" height="10.7" rx="1" fill="#fff"/><rect x="17.7" y="0" width="3.3" height="13.3" rx="1" fill="#fff"/></svg>' +
    '<svg width="19.3" height="13.3" viewBox="0 0 19.3 13.3"><path fill="#fff" d="M0.25 3.9A13.3 13.3 0 0 1 19.05 3.9L16.93 6.02A10.3 10.3 0 0 0 2.37 6.02ZM3.57 7.22A8.6 8.6 0 0 1 15.73 7.22L13.68 9.27A5.7 5.7 0 0 0 5.62 9.27ZM9.65 13.3L7.46 11.11A3.1 3.1 0 0 1 11.84 11.11Z"/></svg>' +
    '<svg width="30.7" height="13.3" viewBox="0 0 30.7 13.3"><rect x="0" y="0" width="27.4" height="13.3" rx="4.2" fill="#fff"/><path d="M28.6 4.4v4.5c1-.3 1.7-1.2 1.7-2.25s-.7-1.95-1.7-2.25Z" fill="#fff" fill-opacity=".6"/></svg>';
  document.addEventListener('DOMContentLoaded', function () {
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    var bar = document.createElement('div'); bar.className = 'sbar'; bar.innerHTML = '<b>09:41</b><i>' + svg + '</i>'; document.body.appendChild(bar);
  });
})();
