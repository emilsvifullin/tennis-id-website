import { batch, computed, effect, signal } from '@preact/signals';
import { isAuthRetryableFetchError, type AuthError, type Session } from '@supabase/supabase-js';
import { flushSync } from 'preact/compat';
import { backend, forgetKept, hasStoredSession, setKeptUser } from './backend';
import { isNetworkError } from './errors';
import { forgetPush } from './push';
import { resetRoute } from './router';
import { storage } from './storage';

/**
 * Signing in, opening an account and getting back into one, as the app does it: the address and a password,
 * a six-digit code from a letter to confirm the address or to set a new password, and the name as the last step
 * of a new account. Every word is the app's (`AuthCopy.swift`).
 */

export type NoticeField = 'email' | 'password' | 'repeatPassword' | 'code' | 'name' | 'general';

export interface AuthNotice {
  text: string;
  field: NoticeField;
  /** Red for a refusal; a calm line for news, as a new code on its way. */
  isError: boolean;
}

const notice = (text: string, field: NoticeField, isError = true): AuthNotice => ({ text, field, isError });

export const COPY = {
  noAccount: notice('Аккаунт с такой почтой не найден.', 'email'),
  wrongPassword: notice('Неверный пароль.', 'password'),
  invalidEmail: notice('Проверьте адрес электронной почты.', 'email'),
  emptyEmail: notice('Введите адрес электронной почты.', 'email'),
  emptyPassword: notice('Введите пароль.', 'password'),
  confirmEmail: notice('Подтвердите адрес электронной почты.', 'code', false),
  banned: notice('Ваш аккаунт заблокирован. Обратитесь в службу поддержки.', 'general'),
  accountExists: notice('Аккаунт с такой почтой уже существует.', 'email'),
  passwordTooShort: notice('Пароль должен содержать не менее 8 символов.', 'password'),
  passwordNeedsDigit: notice('Добавьте в пароль хотя бы одну цифру.', 'password'),
  passwordNeedsLetter: notice('Добавьте в пароль хотя бы одну букву.', 'password'),
  emptyCode: notice('Введите код.', 'code'),
  partialCode: notice('Введите код полностью.', 'code'),
  wrongCode: notice('Неверный код.', 'code'),
  wrongAppCode: notice('Неверный код. Проверьте время на телефоне и попробуйте ещё раз.', 'code'),
  expiredCode: notice('Срок действия кода истёк. Запросите новый код.', 'code'),
  codeResent: notice('Новый код отправлен.', 'code', false),
  sendFailed: notice('Не удалось отправить код. Попробуйте позже.', 'general'),
  recoveryExpired: notice('Запросите новый код для восстановления пароля.', 'general'),
  emptyRepeat: notice('Повторите пароль.', 'repeatPassword'),
  passwordsDiffer: notice('Пароли не совпадают.', 'repeatPassword'),
  samePassword: notice('Новый пароль должен отличаться от предыдущего.', 'password'),
  tooManyAttempts: notice('Слишком много попыток. Попробуйте позже.', 'general'),
  tooManyCodes: notice('Слишком много попыток. Запросите новый код.', 'code'),
  appCodeFirst: notice('Войдите с кодом из приложения-аутентификатора, затем отключите его.', 'general'),
  noConnection: notice('Проверьте подключение к интернету.', 'general'),
  serverError: notice('Что-то пошло не так. Попробуйте позже.', 'general'),
  timedOut: notice('Не удалось выполнить запрос. Попробуйте ещё раз.', 'general'),
  sessionExpired: notice('Войдите в аккаунт повторно.', 'general'),
  badPhone: notice('Проверьте номер телефона.', 'general'),
  nameRequired: notice('Укажите имя и фамилию.', 'name'),
  accountCreated: 'Аккаунт успешно создан.',
  passwordChanged: 'Пароль успешно изменён.',
} as const;

export const CODE_LENGTH = 6;
export const MIN_PASSWORD = 8;
/** How long a code from a letter lives (sign-up, recovery, address change): the server's `GOTRUE_MAILER_OTP_EXP`. */
const CODE_LIFETIME_MS = 15 * 60 * 1000;
const RECOVERY_KEY = 'tennis-recovery';

export function emailProblem(email: string): AuthNotice | null {
  const address = email.trim();
  if (!address) return COPY.emptyEmail;
  const parts = address.split('@');
  const valid =
    parts.length === 2 && parts[0] !== '' && parts[1].includes('.') && !parts[1].startsWith('.') && !parts[1].endsWith('.') && !/\s/.test(address);
  return valid ? null : COPY.invalidEmail;
}

/** The first thing a new password lacks, one at a time, in the order the rules are read. */
export function passwordProblem(password: string): AuthNotice | null {
  if (!password) return COPY.emptyPassword;
  if ([...password].length < MIN_PASSWORD) return COPY.passwordTooShort;
  if (!/\p{N}/u.test(password)) return COPY.passwordNeedsDigit;
  if (!/\p{L}/u.test(password)) return COPY.passwordNeedsLetter;
  return null;
}

export function codeProblem(code: string): AuthNotice | null {
  if (!code) return COPY.emptyCode;
  return code.length < CODE_LENGTH ? COPY.partialCode : null;
}

type Request = 'signIn' | 'registration' | 'sendCode' | 'verifyCode' | 'newPassword' | 'other';

/** A failure in the app's words. */
export function noticeFor(error: unknown, request: Request): AuthNotice {
  if (isNetworkError(error)) {
    const name = (error as { name?: string })?.name;
    return name === 'TimeoutError' ? COPY.timedOut : COPY.noConnection;
  }
  const message = (error as { message?: string })?.message;
  if (message === 'too_many_checks') return COPY.tooManyAttempts;
  const sends = request === 'sendCode' || request === 'registration';
  const code = (error as AuthError)?.code;
  if (!code) return sends ? COPY.sendFailed : COPY.serverError;
  switch (code) {
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return COPY.tooManyAttempts;
    case 'invalid_credentials':
      return COPY.wrongPassword;
    case 'email_not_confirmed':
      return COPY.confirmEmail;
    case 'user_banned':
      return COPY.banned;
    case 'weak_password':
      return COPY.passwordTooShort;
    case 'same_password':
      return COPY.samePassword;
    case 'email_exists':
    case 'user_already_exists':
      return COPY.accountExists;
    case 'otp_expired':
      return COPY.wrongCode;
    case 'mfa_verification_failed':
      return COPY.wrongAppCode;
    case 'mfa_challenge_expired':
      return COPY.timedOut;
    case 'request_timeout':
    case 'hook_timeout':
    case 'hook_timeout_after_retry':
      return COPY.timedOut;
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'no_authorization':
    case 'bad_jwt':
      return request === 'newPassword' ? COPY.recoveryExpired : COPY.sessionExpired;
    default:
      return sends ? COPY.sendFailed : COPY.serverError;
  }
}

export interface PendingCode {
  kind: 'registration' | 'recovery';
  email: string;
  sentAt: number;
}

// MARK: State

export const session = signal<Session | null>(null);
/**
 * Whether a saved sign-in is still being read. With nothing saved there is nothing to wait for: the sign-in form shows
 * at once, without waiting for the server to answer.
 */
export const restoring = signal(hasStoredSession());
/**
 * A saved sign-in that could not be renewed because the server was out of reach: the cabinet says so, with
 * «Повторить», instead of asking for the password of an account that is still signed in.
 */
export const unreachable = signal(false);
export const busy = signal(false);
/** What the open form says under its fields. */
export const accountNotice = signal<AuthNotice | null>(null);
/** What the whole cabinet is told once: a finished step, or a sign-in that ran out. */
export const globalNotice = signal<string | null>(null);
export const pendingCode = signal<PendingCode | null>(null);
export const needsNewPassword = signal(storage.get(RECOVERY_KEY) === '1');

export const userId = computed(() => session.value?.user.id ?? null);
export const hasName = computed(() => {
  const meta = session.value?.user.user_metadata ?? {};
  return String(meta.first_name ?? '').trim() !== '' && String(meta.last_name ?? '').trim() !== '';
});
/** Signed in with no name yet, as right after the code of a new account: the name is the last step. */
export const needsName = computed(() => !!session.value && !hasName.value && !needsNewPassword.value && !restoring.value);

let signingOut = false;
let finishingRegistration = false;

function setRecovery(on: boolean): void {
  needsNewPassword.value = on;
  if (on) storage.set(RECOVERY_KEY, '1');
  else storage.remove(RECOVERY_KEY);
}

export function settleNotice(field: NoticeField): void {
  const current = accountNotice.value;
  if (current && (current.field === field || current.field === 'general')) accountNotice.value = null;
}

export function clearNotice(): void {
  accountNotice.value = null;
}

let wasRecovering = false;

/** Follows the session for the life of the page. */
export function observeSession(): void {
  wasRecovering = needsNewPassword.value;
  backend.client.auth.onAuthStateChange((event, next) => {
    // Explicit logout publishes the session change together with its screen transition.
    if (event === 'SIGNED_OUT' && signingOut) return;
    const wasSignedIn = session.value !== null;
    session.value = next;
    setKeptUser(next?.user.id ?? null);
    if (next || event === 'SIGNED_OUT') unreachable.value = false;
    if (next && !needsNewPassword.value) pendingCode.value = null;
    if (event === 'SIGNED_OUT') {
      // Signed out by the server, not by the person: the sign-in ran out.
      if (wasSignedIn) {
        resetRoute();
        globalNotice.value = needsNewPassword.value ? COPY.recoveryExpired.text : COPY.sessionExpired.text;
      }
      setRecovery(false);
      forgetSecondStep();
    } else if (event === 'INITIAL_SESSION') {
      // A sign-in is still saved, yet none came: its renewal failed. Asked once more, outside this callback (the
      // client's lock is held here), to tell a server out of reach from a sign-in that ran out.
      if (!next && hasStoredSession()) window.setTimeout(() => void retrySession(), 0);
      else {
        if (!next) unreachable.value = false;
        settle(next);
      }
    }
  });
  // A saved sign-in that has to be renewed first, with the server out of reach: the client keeps retrying for about
  // half a minute before it answers, and the page would stay black all that time. After a few seconds (one at once
  // offline) the cabinet says there is no connection, with «Повторить»; a renewal that still comes through opens the
  // cabinet by itself (the session signal), one that fails for good shows the sign-in form.
  if (restoring.value) {
    window.setTimeout(
      () => {
        if (!restoring.value || session.value) return;
        unreachable.value = true;
        restoring.value = false;
      },
      navigator.onLine ? SLOW_RESTORE_MS : 1000,
    );
  }
}

/** How long a saved sign-in may take to come back before the cabinet says the server is out of reach. */
const SLOW_RESTORE_MS = 6000;

/** The first answer about the saved sign-in is in: the cabinet, or the sign-in form. */
function settle(next: Session | null): void {
  restoring.value = false;
  if (!next && wasRecovering) {
    globalNotice.value = COPY.recoveryExpired.text;
    setRecovery(false);
  }
  wasRecovering = false;
}

/** Checks the saved sign-in again: on the first start, and on «Повторить» while the server was out of reach. */
export async function retrySession(): Promise<void> {
  let next: Session | null;
  let error: unknown;
  try {
    ({ data: { session: next }, error } = await backend.client.auth.getSession());
  } catch (thrown) {
    next = null;
    error = thrown;
  }
  if (next) {
    session.value = next;
    setKeptUser(next.user.id);
    unreachable.value = false;
  } else if (error && hasStoredSession() && (isAuthRetryableFetchError(error) || isNetworkError(error))) {
    unreachable.value = true;
    restoring.value = false;
    return;
  } else {
    unreachable.value = false;
  }
  settle(next);
}

async function perform(request: Request, work: () => Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    await work();
  } catch (error) {
    accountNotice.value = noticeFor(error, request);
  } finally {
    busy.value = false;
  }
}

async function accountExists(email: string): Promise<boolean> {
  const { data, error } = await backend.client.rpc('tennis_account_exists', { p_email: email.trim() });
  if (error) throw error;
  return data === true;
}

const redirectTo = () => new URL('./', location.href).href.split('#')[0];

/** Signs in, or opens an account with only its address and password: a code then comes by mail. */
export async function submit(email: string, password: string, registration: boolean): Promise<void> {
  await perform(registration ? 'registration' : 'signIn', async () => {
    clearNotice();
    const auth = backend.client.auth;
    if (registration) {
      const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
      if (error) throw error;
      if (data.user && data.user.identities?.length === 0) {
        // The address already has a confirmed account: the server answers as if it had signed up and sends no letter.
        accountNotice.value = COPY.accountExists;
      } else if (!data.session) {
        pendingCode.value = { kind: 'registration', email, sentAt: Date.now() };
      } else {
        finishingRegistration = true;
      }
      return;
    }
    const { error } = await auth.signInWithPassword({ email, password });
    if (!error) return;
    if (error.code === 'email_not_confirmed') {
      // Registered, the code never entered: a new one goes out and the page asks for it.
      const resent = await auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo() } });
      if (resent.error) {
        accountNotice.value = noticeFor(resent.error, 'sendCode');
        return;
      }
      pendingCode.value = { kind: 'registration', email, sentAt: Date.now() };
      accountNotice.value = COPY.confirmEmail;
      return;
    }
    if (error.code === 'invalid_credentials') {
      // The auth server answers a wrong password and an unknown address alike; the club's own server tells which.
      try {
        accountNotice.value = (await accountExists(email)) ? COPY.wrongPassword : COPY.noAccount;
      } catch (checkError) {
        accountNotice.value = noticeFor(checkError, 'signIn');
      }
      return;
    }
    throw error;
  });
}

/** A forgotten password: a code by mail, then a new password. */
export async function requestRecovery(email: string): Promise<void> {
  await perform('sendCode', async () => {
    clearNotice();
    if (!(await accountExists(email))) {
      accountNotice.value = COPY.noAccount;
      return;
    }
    const { error } = await backend.client.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() });
    if (error) throw error;
    pendingCode.value = { kind: 'recovery', email, sentAt: Date.now() };
  });
}

/** The code from the letter: it confirms a new account and signs it in, or lets a new password be set. */
export async function verify(code: string): Promise<void> {
  const pending = pendingCode.value;
  if (!pending) return;
  await perform('verifyCode', async () => {
    clearNotice();
    if (pending.kind === 'recovery') setRecovery(true);
    const { error } = await backend.client.auth.verifyOtp({
      email: pending.email,
      token: code,
      type: pending.kind === 'recovery' ? 'recovery' : 'signup',
    });
    if (error) {
      if (pending.kind === 'recovery') setRecovery(false);
      if (error.code === 'otp_expired') {
        // One answer for a wrong code and a late one: the letter's age tells which.
        accountNotice.value = Date.now() - pending.sentAt >= CODE_LIFETIME_MS ? COPY.expiredCode : COPY.wrongCode;
        return;
      }
      throw error;
    }
    if (pending.kind === 'registration') finishingRegistration = true;
    pendingCode.value = null;
  });
}

export function dismissPendingCode(): void {
  pendingCode.value = null;
  clearNotice();
}

/** The same letter once more, for one that never came. */
export async function resendCode(): Promise<boolean> {
  const pending = pendingCode.value;
  if (!pending) return false;
  clearNotice();
  let sent = false;
  await perform('sendCode', async () => {
    const auth = backend.client.auth;
    const { error } =
      pending.kind === 'registration'
        ? await auth.resend({ type: 'signup', email: pending.email, options: { emailRedirectTo: redirectTo() } })
        : await auth.resetPasswordForEmail(pending.email, { redirectTo: redirectTo() });
    if (error) throw error;
    pendingCode.value = { ...pending, sentAt: Date.now() };
    accountNotice.value = COPY.codeResent;
    sent = true;
  });
  return sent;
}

/** The name, and the number if one is given, for the club: into the account, and from it into the profile. */
export async function savePlayerName(first: string, last: string, phone: string | null): Promise<void> {
  if (!session.value || needsNewPassword.value) return;
  await perform('other', async () => {
    clearNotice();
    const data: Record<string, string> = { first_name: first.trim(), last_name: last.trim() };
    if (phone) data.phone = phone;
    const { data: updated, error } = await backend.client.auth.updateUser({ data });
    if (error) throw error;
    // The session's own copy of the user carries the name at once, before the token is refreshed.
    if (session.value && updated.user) session.value = { ...session.value, user: updated.user };
    if (finishingRegistration) {
      finishingRegistration = false;
      globalNotice.value = COPY.accountCreated;
    }
  });
}

/**
 * The new password after a recovery. An account with the second step (the club's administrator) gets a new password
 * only from a session that has passed it: the answer is then `'second-step'`, and the form asks for the code first.
 */
export async function updatePassword(password: string): Promise<'second-step' | null> {
  if (!needsNewPassword.value || !session.value) return null;
  let answer: 'second-step' | null = null;
  await perform('newPassword', async () => {
    const { error } = await backend.client.auth.updateUser({ password });
    if (error?.code === 'insufficient_aal') {
      answer = 'second-step';
      return;
    }
    if (error) throw error;
    setRecovery(false);
    globalNotice.value = COPY.passwordChanged;
  });
  return answer;
}

// MARK: Changing the address

/**
 * A code to each address, the current one and the new one; the account keeps the old address until both are entered.
 * Asking again sends both letters anew, with new codes: the ones entered before no longer count.
 */
export async function requestEmailChange(newEmail: string): Promise<void> {
  const { error } = await backend.client.auth.updateUser({ email: newEmail }, { emailRedirectTo: redirectTo() });
  if (error) throw new Error(noticeFor(error, 'sendCode').text);
}

/**
 * One of the two codes, with the address its letter came to. True once the change is done: after the second code,
 * or after the only one while the server sends a code to the new address alone. The session then carries the new
 * address.
 */
export async function confirmEmailChange(address: string, code: string, sentAt: number): Promise<boolean> {
  const { data, error } = await backend.client.auth.verifyOtp({ email: address, token: code, type: 'email_change' });
  if (error) {
    if (error.code !== 'otp_expired') throw new Error(noticeFor(error, 'verifyCode').text);
    // One answer for a wrong code and a late one: the letters' age tells which.
    throw new Error((Date.now() - sentAt >= CODE_LIFETIME_MS ? COPY.expiredCode : COPY.wrongCode).text);
  }
  return !!data.session;
}

// MARK: The second step of the club's administrators

/**
 * The club's panel opens after a second step: by default a code in a letter to the account's address, sent once the
 * password is in; or, when the administrator has turned it on in the settings, a code from an authenticator app
 * (TOTP), the stronger one. The server keeps the word (`tennis.is_admin`): the app's code makes the session `aal2`;
 * the letter's code is recorded by the server for this session, whose token does not change, so the cabinet keeps
 * which session passed it, and asks the server again when it is not sure.
 */

/** A claim of the session's token, as the server reads it. */
function claimOf(token: string | undefined, name: 'aal' | 'session_id'): string | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const value = (JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>)[name];
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

const PASSED_KEY = 'tennis-second-step';
const LETTER_KEY = 'tennis-second-step-letter';

/** The session that passed the step by the letter's code, kept across reloads (the server has the final word). */
const passedByLetter = signal<string | null>(storage.get(PASSED_KEY));
const sessionId = computed(() => claimOf(session.value?.access_token, 'session_id'));
/** This session passed the authenticator app's code. */
const passedByApp = computed(() => claimOf(session.value?.access_token, 'aal') === 'aal2');

/** Signed out: nothing of the step stays in the browser. */
function forgetSecondStep(): void {
  rememberPassed(null);
  storage.remove(LETTER_KEY);
  usesAuthenticator.value = null;
  secondStepUnavailable.value = false;
}

function rememberPassed(id: string | null): void {
  passedByLetter.value = id;
  if (id) storage.set(PASSED_KEY, id);
  else storage.remove(PASSED_KEY);
}

/** This session has passed the second step. */
export const secondStepPassed = computed(() => passedByApp.value || (!!sessionId.value && passedByLetter.value === sessionId.value));
/** The account has the authenticator app on: what the settings show, once the server has said. */
export const usesAuthenticator = signal<boolean | null>(null);
/**
 * The server does not know the second step (an older server): the club's panel opens without it, and the server's
 * own rules decide what it may do. Cleared as soon as one of the club's calls is refused.
 */
export const secondStepUnavailable = signal(false);

/** The club's administrator still has to pass the second step before anything of the club's panel shows. */
export function needsSecondStep(admin: boolean): boolean {
  return admin && !!session.value && !secondStepPassed.value && !secondStepUnavailable.value;
}

/**
 * One of the club's calls refused while the session has not passed the second step (it may have dropped, as after
 * the address changes, or when the app was turned on from another device): the code screen comes back instead of an
 * error. The answer says whether the step was then passed, so the call can be made again; null when the session has
 * passed it by the app's code and the refusal is the server's word.
 */
export function awaitSecondStep(): Promise<boolean> | null {
  if (!session.value || passedByApp.value) return null;
  // A session passed by the letter's code: the server is asked when the code screen opens (prepareSecondStep).
  rememberPassed(null);
  secondStepUnavailable.value = false;
  return new Promise((resolve) => {
    let settled = false;
    // The first run finds the step not passed yet (cleared above): the effect is assigned before it can settle.
    const stop = effect(() => {
      const passed = secondStepPassed.value;
      if (settled || (!passed && session.value && !secondStepUnavailable.value)) return;
      settled = true;
      queueMicrotask(() => stop());
      resolve(passed);
    });
  });
}

export type SecondStep =
  | { kind: 'code'; factorId: string }
  | { kind: 'letter'; email: string; sentAt: number }
  | { kind: 'setup'; factorId: string; secret: string; uri: string; qr: string };

const AUTHENTICATOR_NAME = 'Tennis ID';

interface Letter {
  session: string;
  sentAt: number;
}

/** The last letter sent for this session: a reload does not send another, which would void the code on its way. */
function lastLetter(): Letter | null {
  try {
    const kept = JSON.parse(storage.get(LETTER_KEY) ?? 'null') as Letter | null;
    return kept && kept.session === sessionId.value && Date.now() - kept.sentAt < CODE_LIFETIME_MS ? kept : null;
  } catch {
    return null;
  }
}

/** Sends the letter with the code (Auth's own «reauthentication» letter). Its time, or null when it could not go. */
async function sendLetter(): Promise<number | null> {
  const { error } = await backend.client.auth.reauthenticate();
  // A letter less than a minute old is on its way: the server sends no other; the code in it is the one to type.
  if (error && error.code !== 'over_email_send_rate_limit') throw error;
  const sentAt = error ? (lastLetter()?.sentAt ?? Date.now()) : Date.now();
  if (sessionId.value) storage.set(LETTER_KEY, JSON.stringify({ session: sessionId.value, sentAt } satisfies Letter));
  return sentAt;
}

interface StepState {
  method: 'email' | 'app';
  passed: boolean;
}

/** What the server says about this session's step; null when the server does not know the step (an older one). */
async function stepState(): Promise<StepState | null> {
  const { data, error } = await backend.client.rpc('tennis_second_step');
  if (error) {
    if (error.code === 'PGRST202') return null;
    throw error;
  }
  const state = data as StepState;
  usesAuthenticator.value = state.method === 'app';
  return state;
}

/**
 * What the second step asks for: the app's code, when the account has it on; otherwise the letter's code (the letter
 * goes now, unless one went for this session less than 15 minutes ago). Null when the step is already passed, when the
 * server does not do it, or when asking failed (the form's notice says why).
 */
export async function prepareSecondStep(): Promise<SecondStep | null> {
  let step: SecondStep | null = null;
  await perform('sendCode', async () => {
    clearNotice();
    const state = await stepState();
    if (!state) {
      secondStepUnavailable.value = true;
      return;
    }
    if (state.passed) {
      if (!passedByApp.value) rememberPassed(sessionId.value);
      return;
    }
    if (state.method === 'app') {
      const { data, error } = await backend.client.auth.mfa.listFactors();
      if (error) throw error;
      const verified = data.totp[0];
      if (verified) {
        step = { kind: 'code', factorId: verified.id };
        return;
      }
    }
    const email = session.value?.user.email ?? '';
    const sentAt = lastLetter()?.sentAt ?? (await sendLetter());
    if (sentAt !== null) step = { kind: 'letter', email, sentAt };
  });
  return step;
}

/** A new letter for one that never came; its time, or null (the notice says why). */
export async function resendSecondStepLetter(): Promise<number | null> {
  let sentAt: number | null = null;
  await perform('sendCode', async () => {
    clearNotice();
    storage.remove(LETTER_KEY);
    sentAt = await sendLetter();
    accountNotice.value = COPY.codeResent;
  });
  return sentAt;
}

/** The answer of a code: passed; or what to do next. */
export type StepAnswer = 'passed' | 'wrong' | 'again' | 'app' | null;

/** The six digits, from the letter or from the app: whether the session passed the second step. */
export async function passSecondStep(step: SecondStep, code: string): Promise<StepAnswer> {
  let answer: StepAnswer = null;
  await perform('verifyCode', async () => {
    clearNotice();
    if (step.kind === 'letter') {
      const { data, error } = await backend.client.rpc('tennis_pass_second_step', { p_code: code });
      if (error) throw error;
      switch (data as string) {
        case 'passed':
          storage.remove(LETTER_KEY);
          rememberPassed(sessionId.value);
          answer = 'passed';
          return;
        case 'wrong_code':
          accountNotice.value = COPY.wrongCode;
          answer = 'wrong';
          return;
        case 'too_many':
          storage.remove(LETTER_KEY);
          accountNotice.value = COPY.tooManyCodes;
          answer = 'again';
          return;
        case 'app':
          answer = 'app';
          return;
        default:
          storage.remove(LETTER_KEY);
          accountNotice.value = COPY.expiredCode;
          answer = 'again';
          return;
      }
    }
    const { error } = await backend.client.auth.mfa.challengeAndVerify({ factorId: step.factorId, code });
    if (error?.code === 'mfa_totp_verify_not_enabled') {
      secondStepUnavailable.value = true;
      return;
    }
    if (error?.code === 'mfa_verification_failed') {
      accountNotice.value = COPY.wrongAppCode;
      answer = 'wrong';
      return;
    }
    if (error) throw error;
    answer = 'passed';
  });
  return answer;
}

// MARK: Turning the authenticator app on and off (the club's settings)

/** Whether the account has the app on, asked of the server (for the settings). */
export async function loadSecondStepMethod(): Promise<void> {
  try {
    await stepState();
  } catch {
    /* the settings keep showing what they had */
  }
}

/**
 * A new key for the authenticator app. A key left unconfirmed by an earlier try is removed first: the server refuses a
 * second one by the same name. Throws in the app's words.
 */
export async function startAuthenticator(): Promise<Extract<SecondStep, { kind: 'setup' }>> {
  const mfa = backend.client.auth.mfa;
  const { data, error } = await mfa.listFactors();
  if (error) throw new Error(noticeFor(error, 'other').text);
  for (const factor of data.all) {
    if (factor.factor_type !== 'totp' || factor.status !== 'unverified') continue;
    const { error: removeError } = await mfa.unenroll({ factorId: factor.id });
    if (removeError) throw new Error(noticeFor(removeError, 'other').text);
  }
  const enrolled = await mfa.enroll({ factorType: 'totp', friendlyName: AUTHENTICATOR_NAME, issuer: AUTHENTICATOR_NAME });
  if (enrolled.error) throw new Error(noticeFor(enrolled.error, 'other').text);
  const { id, totp } = enrolled.data;
  return { kind: 'setup', factorId: id, secret: totp.secret, uri: totp.uri, qr: totp.qr_code };
}

/** The first code of the new key: the app is on from now, and this session has passed it. */
export async function confirmAuthenticator(factorId: string, code: string): Promise<boolean> {
  const answer = await passSecondStep({ kind: 'code', factorId }, code);
  if (answer === 'passed') {
    usesAuthenticator.value = true;
    return true;
  }
  return false;
}

/**
 * The app turned off: from a session that passed its code, which stays past the second step; the next sign-in asks
 * for a letter's code. Throws in the app's words.
 */
export async function stopAuthenticator(): Promise<void> {
  const auth = backend.client.auth;
  const { error: keepError } = await backend.client.rpc('tennis_keep_second_step');
  if (keepError) throw new Error(keepError.code === '42501' ? COPY.appCodeFirst.text : COPY.serverError.text);
  const { data, error } = await auth.mfa.listFactors();
  if (error) throw new Error(noticeFor(error, 'other').text);
  for (const factor of data.all) {
    if (factor.factor_type !== 'totp') continue;
    const { error: removeError } = await auth.mfa.unenroll({ factorId: factor.id });
    if (removeError) throw new Error(noticeFor(removeError, 'other').text);
  }
  rememberPassed(sessionId.value);
  usesAuthenticator.value = false;
  // A token without the factor (aal1): the session stays past the step by the server's record.
  await auth.refreshSession();
}

export async function signOut(): Promise<void> {
  if (signingOut) return;
  signingOut = true;
  // The confirmation's dimming stays over the cabinet while the session closes, and the sign-in screen comes in
  // from it: the cabinet does not light up again for a moment in between (auth.css).
  document.documentElement.classList.add('is-signing-out');
  try {
    // Unregister this browser while its session can still authorize the request.
    await forgetPush();
    forgetKept();
    await backend.client.auth.signOut({ scope: 'local' });
  } finally {
    const showSignIn = () => flushSync(() => batch(() => {
      setRecovery(false);
      pendingCode.value = null;
      unreachable.value = false;
      forgetSecondStep();
      setKeptUser(null);
      session.value = null;
      resetRoute();
      document.documentElement.classList.remove('is-signing-out');
    }));
    try {
      if (document.startViewTransition && !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const transition = document.startViewTransition(showSignIn);
        await transition.updateCallbackDone;
      } else {
        showSignIn();
      }
    } finally {
      signingOut = false;
      document.documentElement.classList.remove('is-signing-out');
    }
  }
}
