#!/usr/bin/env node
/**
 * End-to-end check of the cabinet's calls against the live server (api.tennis-id.ru), with accounts of its own.
 *
 *   SUPABASE_SECRET_KEY=… node scripts/e2e.mjs seed       test player + admin, a court, groups, sessions
 *   SUPABASE_SECRET_KEY=… node scripts/e2e.mjs run        seed, go through the flows, clean up
 *   SUPABASE_SECRET_KEY=… node scripts/e2e.mjs frequency  the frequency-request steps alone, after seed
 *   SUPABASE_SECRET_KEY=… node scripts/e2e.mjs cleanup    remove everything `seed` made
 *
 * The secret key is the server's SERVICE_ROLE_KEY (in /opt/supabase/.env on the server). SQL — only to make the test
 * admin an admin (`tennis.set_role`), to read the deletion log and to remove the test court and groups — goes over SSH
 * to the server's psql (E2E_SSH, default root@129.101.113.35 with the key ~/.ssh/tennis_timeweb). Nothing else in the
 * database is touched: every row this script makes is remembered in the state file (E2E_STATE, a temporary file by
 * default) and only those rows are removed. Passwords live in that file only and are never printed.
 *
 * The club's calls need the second step of sign-in. By default it is a code in a letter to the account's address: the
 * test admin's address does not exist, so instead of sending a letter the script writes the code where Auth keeps it
 * (`auth.users.reauthentication_token`, over SSH, as Auth would for a letter) and enters it — the server's check of the
 * code and of the session is the real one. `run` then turns the authenticator app on for the test admin (its key is
 * kept in the state file, like the passwords) and checks that only the app's code counts, and off again.
 */
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = 'https://api.tennis-id.ru';
const PUBLISHABLE = 'sb_publishable_tQtzV7H6xImM5X2XhfqcJQ_yLnby7Xm';
const SSH = (process.env.E2E_SSH || `-i ${join(homedir(), '.ssh', 'tennis_timeweb')} root@129.101.113.35`).split(' ');
/** psql on the server, as the database owner; the query comes on stdin, so nothing in it is read by a shell. */
const PSQL =
  'PGPASSWORD=$(grep -m1 ^POSTGRES_PASSWORD= /opt/supabase/.env | cut -d= -f2-) ' +
  'psql postgresql://supabase_admin@127.0.0.1:54322/postgres -X -q -At -v ON_ERROR_STOP=1';
const STATE = process.env.E2E_STATE || join(tmpdir(), 'tennis-cabinet-e2e.json');
const SECRET = process.env.SUPABASE_SECRET_KEY;

if (!SECRET) {
  console.error('SUPABASE_SECRET_KEY is required.');
  process.exit(2);
}

const service = createClient(URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
const loadState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null);
const saveState = (state) => {
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  chmodSync(STATE, 0o600);
};

/** SQL on the server, for the things the API cannot do. Values are UUIDs and e-mails this script made. */
function sql(query) {
  execFileSync('ssh', [...SSH, PSQL], { input: query, stdio: ['pipe', 'ignore', 'inherit'] });
}
/** The rows a read-only query answers, for checks the API cannot see (the deletion log). */
function sqlRows(query) {
  const out = execFileSync('ssh', [...SSH, PSQL], {
    input: `select coalesce(json_agg(t), '[]') from (${query}) t`,
    stdio: ['pipe', 'pipe', 'inherit'],
  }).toString();
  return JSON.parse(out);
}
const uuidList = (ids) => {
  ids.forEach((id) => {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(`not a uuid: ${id}`);
  });
  return `array[${ids.map((id) => `'${id}'`).join(',')}]::uuid[]`;
};

/** The code an authenticator app shows for a key (RFC 6238: SHA-1, six digits, 30 seconds). */
function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/=+$/, '').toUpperCase()].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/**
 * Signs in with the password and, for the admin, the second step: the authenticator's code when it is on, otherwise
 * the letter's code. The session the cabinet has.
 */
async function signIn(account, secondStep = true) {
  const client = createClient(URL, PUBLISHABLE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  if (error) throw new Error(`sign-in ${account.email}: ${error.message}`);
  if (secondStep && account.totp) {
    const { error: stepError } = await client.auth.mfa.challengeAndVerify({ factorId: account.totp.factor, code: totp(account.totp.secret) });
    if (stepError) throw new Error(`second step ${account.email}: ${stepError.message}`);
  } else if (secondStep && account.role === 'admin') {
    const answer = await enterLetterCode(client, account);
    if (answer !== 'passed') throw new Error(`second step by letter ${account.email}: ${answer}`);
  }
  return client;
}

/** A letter's code, as Auth keeps it after `reauthenticate` (hex sha224 of the address and the code), for the account. */
function mailCode(account, code, minutesAgo = 0) {
  if (!/^[0-9]{6}$/.test(code) || !/^[0-9a-f-]{36}$/.test(account.id)) throw new Error('bad code or id');
  sql(`update auth.users set reauthentication_token = encode(sha224(convert_to(email || '${code}', 'UTF8')), 'hex'),
       reauthentication_sent_at = now() - interval '${Number(minutesAgo)} minutes' where id = '${account.id}'`);
}

/** The letter's code entered by the session: the server's answer (`passed`, `wrong_code`, …). */
async function enterLetterCode(client, account, code = String(randomBytes(3).readUIntBE(0, 3) % 1e6).padStart(6, '0'), typed = code) {
  mailCode(account, code);
  return call(client, 'tennis_pass_second_step', { p_code: typed });
}

/** The admin's authenticator, as the cabinet sets it up; nothing when the server does not take codes yet. */
async function enrollSecondStep(account) {
  const client = await signIn(account);
  const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Tennis ID', issuer: 'Tennis ID' });
  if (error?.code === 'mfa_totp_enroll_not_enabled') return;
  if (error) throw new Error(`enroll: ${error.message}`);
  const { error: verifyError } = await client.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) });
  if (verifyError) throw new Error(`enroll verify: ${verifyError.message}`);
  account.totp = { factor: data.id, secret: data.totp.secret };
}

async function call(client, fn, args = {}) {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

async function expectError(client, fn, args, code) {
  const { error } = await client.rpc(fn, args);
  if (!error || !error.message.includes(code)) throw new Error(`${fn}: expected ${code}, got ${error ? error.message : 'success'}`);
}

let passed = 0;
async function step(name, run) {
  try {
    await run();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}\n    ${error.message}`);
    throw error;
  }
}

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// MARK: Seed

async function seed() {
  if (loadState()) throw new Error(`State file exists (${STATE}): run cleanup first.`);
  const tag = randomBytes(3).toString('hex');
  const make = (role, first, last) => ({ role, email: `cabinet-e2e-${tag}-${role}@example.com`, password: randomBytes(18).toString('base64url'), first, last });
  const state = { tag, accounts: { player: make('player', 'Тест', 'Игрок'), admin: make('admin', 'Тест', 'Администратор') }, courts: [], groups: [], trials: [] };
  saveState(state);

  for (const account of Object.values(state.accounts)) {
    const { data, error } = await service.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { first_name: account.first, last_name: account.last, phone: '+7 900 000-00-00' },
    });
    if (error) throw new Error(`createUser: ${error.message}`);
    account.id = data.user.id;
    saveState(state);
  }
  sql(`select tennis.set_role('${state.accounts.admin.email}', 'admin')`);

  const admin = await signIn(state.accounts.admin);
  const player = await signIn(state.accounts.player);
  await call(admin, 'tennis_me');
  await call(player, 'tennis_me');
  state.transferBefore = await call(admin, 'tennis_transfer_details');
  saveState(state);

  const court = await call(admin, 'tennis_admin_save_court', { p_id: null, p_name: `E2E корт ${tag}`, p_address: 'Москва, ул. Живописная, 21', p_short_address: 'Живописная, 21' });
  state.courts.push(court.id);
  saveState(state);
  const tuesday = await call(admin, 'tennis_admin_save_group', { p_id: null, p_title: `E2E вторник ${tag}`, p_court: court.id, p_weekday: 2, p_starts_at: '19:30', p_duration: 90, p_capacity: 6, p_coach: 'Тренер' });
  state.groups.push(tuesday.id);
  saveState(state);
  const saturday = await call(admin, 'tennis_admin_save_group', { p_id: null, p_title: `E2E суббота ${tag}`, p_court: court.id, p_weekday: 6, p_starts_at: '10:00', p_duration: 60, p_capacity: 4, p_coach: '' });
  state.groups.push(saturday.id);
  saveState(state);

  const first = new Date(Date.now() + 3 * 3600_000);
  const from = `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 2, 0));
  const to = last.toISOString().slice(0, 10);
  await call(admin, 'tennis_admin_generate_all', { p_groups: state.groups, p_from: from, p_to: to });
  await call(admin, 'tennis_admin_set_members', { p_group: tuesday.id, p_players: [state.accounts.player.id], p_member: true, p_beyond_places: false });
  await call(admin, 'tennis_admin_set_members', { p_group: saturday.id, p_players: [state.accounts.player.id], p_member: true, p_beyond_places: false });
  await call(admin, 'tennis_admin_set_level', { p_player: state.accounts.player.id, p_level: 'beginner' }).catch(() => undefined);
  saveState(state);
  return state;
}

// MARK: Flows

async function run() {
  const state = await seed();
  console.log('Seeded test accounts, a court, two groups and their sessions.');
  let admin = await signIn(state.accounts.admin);
  const player = await signIn(state.accounts.player);
  const playerId = state.accounts.player.id;

  try {
    const account = state.accounts.admin;
    const refused = async (client, what) => {
      const { error } = await client.rpc('tennis_admin_players', { p_search: null });
      assert(error && error.message.includes('not_allowed'), `${what}: expected not_allowed, got ${error ? error.message : 'success'}`);
    };
    let byLetter;
    await step('the club panel needs the second step: by default, a code in a letter', async () => {
      const halfway = await signIn(account, false);
      const me = await call(halfway, 'tennis_me');
      assert(me.role === 'admin', `tennis_me before the second step: role ${me.role}`);
      await refused(halfway, 'password alone');
      const before = await call(halfway, 'tennis_second_step');
      assert(before.method === 'email' && before.passed === false, `step before: ${JSON.stringify(before)}`);
      assert((await enterLetterCode(halfway, account, '123456', '654321')) === 'wrong_code', 'a wrong code passed');
      assert((await enterLetterCode(halfway, account, '123457')) === 'passed', 'the right code did not pass');
      assert((await call(halfway, 'tennis_pass_second_step', { p_code: '123457' })) === 'expired', 'the same code passed twice');
      const after = await call(halfway, 'tennis_second_step');
      assert(after.method === 'email' && after.passed === true, `step after: ${JSON.stringify(after)}`);
      await call(halfway, 'tennis_admin_players', { p_search: null });
      // Another session of the same account has not passed it.
      await refused(await signIn(account, false), 'another session');
      // A letter older than 15 minutes.
      const late = await signIn(account, false);
      mailCode(account, '222333', 16);
      assert((await call(late, 'tennis_pass_second_step', { p_code: '222333' })) === 'expired', 'an old letter passed');
      byLetter = halfway;
    });

    await step('with the authenticator app on, only its code counts', async () => {
      await enrollSecondStep(account);
      saveState(state);
      await refused(byLetter, 'a session passed by letter, the app now on');
      const halfway = await signIn(account, false);
      assert((await enterLetterCode(halfway, account)) === 'app', 'a letter code with the app on');
      await refused(halfway, 'a letter code with the app on');
      const withApp = await signIn(account);
      const step2 = await call(withApp, 'tennis_second_step');
      assert(step2.method === 'app' && step2.passed === true, `step with the app: ${JSON.stringify(step2)}`);
      await call(withApp, 'tennis_admin_players', { p_search: null });
      admin = withApp;
    });

    await step('player sees the schedule of both groups', async () => {
      const now = Date.now();
      const s = await call(player, 'tennis_schedule', { p_from: new Date(now - 40 * 86400_000).toISOString(), p_to: new Date(now + 70 * 86400_000).toISOString() });
      assert(Array.isArray(s.sessions) ? s.sessions.length > 0 : JSON.stringify(s).includes('starts_at'), 'no sessions in the schedule');
    });

    let payment;
    await step('player gets a quote and starts a payment', async () => {
      const quote = await call(player, 'tennis_quote', { p_kind: 'month' });
      assert(quote && quote.price > 0, `quote: ${JSON.stringify(quote)}`);
      const started = await call(player, 'tennis_start_payment', { p_kind: 'month' });
      payment = started.payment;
      assert(payment && payment.status === 'pending', 'payment not pending');
    });

    await step('club sets transfer details; player reports the transfer', async () => {
      await call(admin, 'tennis_admin_set_transfer_details', { p_phone: '+79000000000', p_banks: 'Тест Банк', p_recipient: 'Тест Т.' });
      const details = await call(player, 'tennis_transfer_details');
      assert(details.banks === 'Тест Банк', 'details not saved');
      await call(player, 'tennis_report_payment', { p_payment: payment.id });
    });

    await step('club sees and confirms the payment; player has a paid pass', async () => {
      const list = await call(admin, 'tennis_admin_payments', { p_status: null });
      assert(JSON.stringify(list).includes(payment.id), 'payment not listed for the club');
      await call(admin, 'tennis_admin_confirm_payment', { p_payment: payment.id, p_method: 'transfer' });
      await expectError(admin, 'tennis_admin_confirm_payment', { p_payment: payment.id, p_method: 'transfer' }, 'payment_not_pending');
      const passes = await call(player, 'tennis_my_passes');
      assert(JSON.stringify(passes).includes('"paid"'), 'no paid pass');
    });

    let upcoming;
    await step('player cancels a training and restores it', async () => {
      const now = Date.now();
      const s = await call(player, 'tennis_schedule', { p_from: new Date(now).toISOString(), p_to: new Date(now + 70 * 86400_000).toISOString() });
      const sessions = (s.sessions ?? []).filter((x) => Date.parse(x.starts_at) > now + 2 * 86400_000);
      upcoming = sessions[0];
      assert(upcoming, 'no session two days ahead');
      await call(player, 'tennis_cancel_session', { p_session: upcoming.id });
      await call(player, 'tennis_restore_session', { p_session: upcoming.id });
    });

    await step('club cancels a session with a note and restores it', async () => {
      await call(admin, 'tennis_admin_cancel_session', { p_session: upcoming.id, p_note: 'Корт закрыт (тест)', p_replacements: [] });
      const roster = await call(admin, 'tennis_admin_roster', { p_session: upcoming.id });
      assert(roster, 'no roster');
      await call(admin, 'tennis_admin_restore_session', { p_session: upcoming.id });
    });

    await step('chat: player writes, club answers, both read', async () => {
      const first = await call(player, 'tennis_support_send', { p_id: crypto.randomUUID(), p_text: 'Здравствуйте! Это тест кабинета.' });
      assert(first, 'player message not saved');
      const threads = await call(admin, 'tennis_admin_threads', { p_search: null });
      assert(JSON.stringify(threads).includes(playerId), 'thread not listed for the club');
      await call(admin, 'tennis_support_read', { p_player: playerId });
      const reply = crypto.randomUUID();
      await call(admin, 'tennis_support_send', { p_id: reply, p_text: 'Ответ клуба (тест).', p_player: playerId });
      await call(admin, 'tennis_support_edit', { p_id: reply, p_text: 'Ответ клуба, исправленный (тест).' });
      const history = await call(player, 'tennis_support_history', {});
      assert(JSON.stringify(history).includes('исправленный'), 'edit not visible to the player');
      await call(player, 'tennis_support_read', {});
      await call(admin, 'tennis_support_delete', { p_ids: [reply], p_for_everyone: true, p_player: playerId });
    });

    await step('club: players, levels, groups, archive', async () => {
      const players = await call(admin, 'tennis_admin_players', { p_search: 'Тест' });
      assert(JSON.stringify(players).includes(playerId), 'player not found by name');
      const one = await call(admin, 'tennis_admin_player', { p_player: playerId });
      assert(one, 'no player card');
      const catalog = await call(admin, 'tennis_admin_catalog');
      assert(JSON.stringify(catalog).includes(state.groups[0]), 'group not in the catalog');
      await call(admin, 'tennis_admin_move_member', { p_player: playerId, p_from: state.groups[1], p_to: state.groups[0], p_beyond_places: true }).catch((error) => {
        if (!/already|member/.test(error.message)) throw error;
      });
    });

    await step('settings and profile', async () => {
      await call(player, 'tennis_update_settings', { p_settings: { notify_support: false } });
      const me = await call(player, 'tennis_me');
      assert(me.notify_support === false, 'setting not saved');
      await call(player, 'tennis_update_profile', { p_first_name: 'Тест', p_last_name: 'Игрок-2', p_phone: '+7 900 000-00-01' });
    });

    await step('browser notifications: subscribe and unsubscribe', async () => {
      // Only the browsers' own push services are accepted; this subscription is never sent to.
      const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${state.tag}`;
      const p256dh = Buffer.alloc(65, 4).toString('base64url');
      await call(player, 'tennis_register_web_push', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: Buffer.alloc(16, 1).toString('base64url'), p_club_prefs: {} });
      await expectError(player, 'tennis_register_web_push', { p_endpoint: 'http://insecure', p_p256dh: p256dh, p_auth: 'x', p_club_prefs: {} }, 'bad_subscription');
      await expectError(player, 'tennis_register_web_push', { p_endpoint: `https://push.example.com/e2e/${state.tag}`, p_p256dh: p256dh, p_auth: Buffer.alloc(16, 1).toString('base64url'), p_club_prefs: {} }, 'bad_subscription');
      await call(player, 'tennis_unregister_web_push', { p_endpoint: endpoint });
    });

    await frequencySteps(admin, player);

    await step("club deletes a player's account at their request: files first, then the account, with a log line", async () => {
      const gone = { role: 'player', email: `cabinet-e2e-${state.tag}-gone@example.com`, password: randomBytes(18).toString('base64url'), first: 'Тест', last: 'Удаляемый' };
      state.accounts.gone = gone;
      saveState(state);
      const { data: made, error: madeError } = await service.auth.admin.createUser({ email: gone.email, password: gone.password, email_confirm: true, user_metadata: { first_name: gone.first, last_name: gone.last } });
      if (madeError) throw new Error(`createUser: ${madeError.message}`);
      gone.id = made.user.id;
      saveState(state);
      const client = await signIn(gone);
      await call(client, 'tennis_me');
      const { error: uploadError } = await client.storage.from('tennis-support').upload(`${gone.id}/e2e-message/note.txt`, new Blob(['e2e']), { contentType: 'text/plain' });
      assert(!uploadError, `upload: ${uploadError?.message}`);

      await expectError(player, 'tennis_admin_delete_player', { p_id: gone.id, p_reason: null }, 'forbidden');
      await expectError(admin, 'tennis_admin_delete_player', { p_id: state.accounts.admin.id, p_reason: null }, 'use_delete_account');
      await expectError(admin, 'tennis_admin_delete_player', { p_id: '00000000-0000-4000-8000-000000000000', p_reason: null }, 'not_found');

      // As the cabinet does it: the player's folder with the club's own rights, then the account.
      const files = await listAll(gone.id, admin);
      assert(files.length === 1, `the club sees ${files.length} files of the player`);
      const { error: removeError } = await admin.storage.from('tennis-support').remove(files);
      assert(!removeError, `remove: ${removeError?.message}`);
      await call(admin, 'tennis_admin_delete_player', { p_id: gone.id, p_reason: `E2E ${state.tag}` });
      await expectError(admin, 'tennis_admin_delete_player', { p_id: gone.id, p_reason: null }, 'not_found');

      const { data: still } = await service.auth.admin.getUserById(gone.id);
      assert(!still?.user, 'the account is still there');
      assert((await listAll(gone.id)).length === 0, 'files are left in the bucket');
      const players = await call(admin, 'tennis_admin_players', { p_search: null });
      assert(!players.some((p) => p.id === gone.id), 'the club still lists the player');
      const logged = sqlRows(`select count(*)::int as n from tennis.deletion_log where reason like '%E2E ${state.tag}' and performed_by = '${state.accounts.admin.id}'`);
      assert(Number(logged[0]?.n) === 1, `deletion log: ${JSON.stringify(logged)}`);
    });

    await step('a stranger cannot call club functions', async () => {
      const { error } = await player.rpc('tennis_admin_players', { p_search: null });
      assert(error, 'player could list players');
    });

    await step('the authenticator app turned off: this session stays in, the next sign-in takes a letter', async () => {
      const { error: keptPlayer } = await player.rpc('tennis_keep_second_step');
      assert(keptPlayer, 'a player kept a second step');
      await call(admin, 'tennis_keep_second_step');
      const { data, error } = await admin.auth.mfa.listFactors();
      if (error) throw new Error(`factors: ${error.message}`);
      for (const factor of data.all) {
        const { error: offError } = await admin.auth.mfa.unenroll({ factorId: factor.id });
        if (offError) throw new Error(`unenroll: ${offError.message}`);
      }
      delete state.accounts.admin.totp;
      saveState(state);
      const { error: refreshError } = await admin.auth.refreshSession();
      if (refreshError) throw new Error(`refresh: ${refreshError.message}`);
      const step3 = await call(admin, 'tennis_second_step');
      assert(step3.method === 'email' && step3.passed === true, `step after the app is off: ${JSON.stringify(step3)}`);
      await call(admin, 'tennis_admin_players', { p_search: null });
      const next = await signIn(state.accounts.admin, false);
      const { error: nextError } = await next.rpc('tennis_admin_players', { p_search: null });
      assert(nextError && nextError.message.includes('not_allowed'), 'the next sign-in got in without a code');
      assert((await enterLetterCode(next, state.accounts.admin)) === 'passed', 'the letter after the app is off');
    });

    console.log(`\n${passed} checks passed.`);
  } finally {
    await cleanup();
  }
}

/**
 * The player asks to train more or less often: one open request, changed and taken back; the club marks one done and
 * declines another, and the player sees the answer. The player is in two groups, so 2 a week is what they have.
 */
async function frequencySteps(admin, player) {
  const mine = async () => (await call(player, 'tennis_me')).frequency_request;
  // The player's groups depend on the steps before (the full run moves them around): the request says how many it has.
  let first;
  let current = 0;
  const not = (n) => (n === current ? n + 1 : n);
  await step('frequency: player asks, asks again, takes it back', async () => {
    await expectError(player, 'tennis_request_frequency', { p_frequency: 9 }, 'invalid_frequency');
    first = await call(player, 'tennis_request_frequency', { p_frequency: 7 });
    current = first.from;
    assert(first.status === 'pending' && first.to === 7 && current !== 7, `request: ${JSON.stringify(first)}`);
    if (current >= 1) await expectError(player, 'tennis_request_frequency', { p_frequency: current }, 'same_frequency');
    const again = await call(player, 'tennis_request_frequency', { p_frequency: 8 });
    assert(again.id === first.id && again.to === 8, 'asking again made a second request');
    const shown = await mine();
    assert(shown && shown.id === first.id && shown.status === 'pending', 'tennis_me does not show the open request');
    const list = await call(admin, 'tennis_admin_frequency_requests');
    const row = list.find((r) => r.id === first.id);
    assert(row && row.status === 'pending' && row.player_name, 'club does not see the request');
    await call(player, 'tennis_cancel_frequency_request');
    assert((await mine()) === null, 'a cancelled request still shows');
    await expectError(admin, 'tennis_admin_decide_frequency_request', { p_id: first.id, p_status: 'done', p_reply: null }, 'request_not_open');
  });
  await step('frequency: club marks one done with a reply, declines another', async () => {
    const asked = await call(player, 'tennis_request_frequency', { p_frequency: not(1) });
    await expectError(player, 'tennis_admin_decide_frequency_request', { p_id: asked.id, p_status: 'done', p_reply: null }, '');
    await call(admin, 'tennis_admin_decide_frequency_request', { p_id: asked.id, p_status: 'done', p_reply: 'Оставили субботу' });
    let shown = await mine();
    assert(shown && shown.status === 'done' && shown.reply === 'Оставили субботу', `answer: ${JSON.stringify(shown)}`);
    const next = await call(player, 'tennis_request_frequency', { p_frequency: not(3) });
    assert(next.id !== asked.id && next.status === 'pending', 'a new request after an answer');
    await call(admin, 'tennis_admin_decide_frequency_request', { p_id: next.id, p_status: 'declined', p_reply: null });
    shown = await mine();
    assert(shown && shown.id === next.id && shown.status === 'declined', 'declined answer not shown');
    await expectError(admin, 'tennis_admin_decide_frequency_request', { p_id: next.id, p_status: 'maybe', p_reply: null }, 'invalid_status');
  });
}

// MARK: Cleanup

async function cleanup() {
  const state = loadState();
  if (!state) {
    console.log('Nothing to clean up.');
    return;
  }
  const { admin: adminAccount } = state.accounts;
  if (adminAccount.id && state.transferBefore) {
    const admin = await signIn(adminAccount).catch(() => null);
    if (admin) {
      const t = state.transferBefore;
      await call(admin, 'tennis_admin_set_transfer_details', { p_phone: t.phone ?? '', p_banks: t.banks ?? '', p_recipient: t.recipient ?? '' }).catch((e) => console.error(e.message));
    }
  }
  const accounts = Object.values(state.accounts);
  for (const account of accounts) {
    if (!account.id) continue;
    for (const folder of [account.id]) {
      const paths = await listAll(folder);
      if (paths.length) await service.storage.from('tennis-support').remove(paths);
    }
  }
  if (state.groups.length) sql(`delete from tennis.groups where id = any(${uuidList(state.groups)})`);
  // Groups and courts made by hand in the cabinet while testing carry the run's tag in their names.
  if (/^[0-9a-f]{6}$/.test(state.tag)) {
    sql(`delete from tennis.groups where title like 'E2E %${state.tag}%'`);
    sql(`delete from tennis.courts where name like 'E2E %${state.tag}%'`);
    // The log line of the test deletion: the journal keeps real deletions only.
    sql(`delete from tennis.deletion_log where reason like '%E2E ${state.tag}'`);
  }
  if (state.courts.length) sql(`delete from tennis.courts where id = any(${uuidList(state.courts)})`);
  if (state.trials.length) sql(`delete from tennis.trial_requests where id = any(${uuidList(state.trials)})`);
  for (const account of accounts) {
    if (!account.id) continue;
    const { error } = await service.auth.admin.deleteUser(account.id);
    if (error && !/not found/i.test(error.message)) throw new Error(`deleteUser: ${error.message}`);
  }
  rmSync(STATE);
  console.log('Removed the test accounts and everything they made.');
}

async function listAll(prefix, client = service) {
  const out = [];
  const { data } = await client.storage.from('tennis-support').list(prefix, { limit: 1000 });
  for (const item of data ?? []) {
    const path = `${prefix}/${item.name}`;
    if (item.id) out.push(path);
    else out.push(...(await listAll(path, client)));
  }
  return out;
}

const command = process.argv[2];
/** The frequency steps alone, on accounts `seed` made. */
async function frequency() {
  const state = loadState();
  if (!state) throw new Error('Run seed first.');
  await frequencySteps(await signIn(state.accounts.admin), await signIn(state.accounts.player));
  console.log(`\n${passed} checks passed.`);
}

const commands = { seed: async () => (await seed(), console.log(`Seeded. Accounts are in ${STATE}.`)), run, frequency, cleanup };
if (!commands[command]) {
  console.error('Usage: node scripts/e2e.mjs seed | run | frequency | cleanup');
  process.exit(2);
}
commands[command]().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
