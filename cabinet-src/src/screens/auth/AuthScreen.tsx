import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  accountNotice,
  busy,
  clearNotice,
  codeProblem,
  COPY,
  dismissPendingCode,
  emailProblem,
  needsName,
  needsNewPassword,
  passSecondStep,
  passwordProblem,
  pendingCode,
  prepareSecondStep,
  requestRecovery,
  resendCode,
  resendSecondStepLetter,
  savePlayerName,
  secondStepPassed,
  session,
  settleNotice,
  signOut,
  submit,
  updatePassword,
  verify,
  type AuthNotice,
  type NoticeField,
  type SecondStep,
} from '../../lib/auth';
import { formatPhone, isBlankPhone, normalizePhone } from '../../lib/format';
import { Icon } from '../../ui/icons';
import { Button, CodeInput, Spinner } from '../../ui/kit';
import { wallUrl } from '../../ui/shell';

/**
 * Signing in and everything before the cabinet opens: the wordmark and the sign-in form at once (no welcome page to
 * tap through), registration and recovery a tap away, the code from the letter, the name of a new account, a new
 * password; and for the club's administrator the second step: a code from a letter, or from the authenticator app when it is turned on.
 */

type Mode = 'signIn' | 'registration' | 'recovery';

/** A keyboard of its own (a computer) gets the cursor in the first field; a phone keeps its keyboard down until a tap. */
function focusOnDesktop(input: HTMLInputElement | null): void {
  if (input && window.matchMedia('(hover: hover) and (pointer: fine)').matches) input.focus({ preventScroll: true });
}

/** The browser filled this field in from the saved passwords. */
function autofilled(field: Element): boolean {
  for (const mark of [':autofill', ':-webkit-autofill']) {
    try {
      if (field.matches(mark)) return true;
    } catch {
      // This browser does not know the mark.
    }
  }
  return false;
}

export function AuthScreen() {
  const [mode, setModeNow] = useState<Mode>(() => (needsName.value ? 'registration' : 'signIn'));
  // The first form is simply there; only a change of form (to registration, recovery and back) slides in.
  const [moved, setMoved] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const previousHeight = useRef(0);
  const setMode = (next: Mode) => {
    previousHeight.current = cardRef.current?.getBoundingClientRect().height ?? 0;
    setMoved(true);
    setModeNow(next);
  };
  const [email, setEmail] = useState('');

  useEffect(() => {
    document.title = 'Вход — Tennis ID';
  }, []);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const from = previousHeight.current;
    previousHeight.current = 0;
    if (!card || !from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = card.getBoundingClientRect().height;
    if (from === to) return;
    const transition = card.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    return () => transition.cancel();
  }, [mode]);

  let content: ComponentChildren;
  if (needsNewPassword.value && session.value) content = <NewPasswordForm />;
  else if (pendingCode.value) content = <CodeForm />;
  else if (needsName.value) content = <NameForm />;
  else if (mode === 'recovery') content = <RecoveryForm email={email} setEmail={setEmail} onBack={() => setMode('signIn')} />;
  else content = <AccountForm mode={mode} setMode={setMode} email={email} setEmail={setEmail} />;

  return (
    <AuthFrame cardRef={cardRef}>
      <div class={moved || contentKey(mode) !== mode ? 'auth__enter' : undefined} key={contentKey(mode)}>
        {content}
      </div>
    </AuthFrame>
  );
}

/** The photo, the wordmark and the card the forms stand in. */
function AuthFrame({ cardRef, children }: { cardRef?: Ref<HTMLDivElement>; children: ComponentChildren }) {
  return (
    <div class="auth">
      <div class="auth__photo" style={{ backgroundImage: `url(${wallUrl('welcome')})` }} aria-hidden="true" />
      <div class="auth__viewport">
        <div class="auth__panel">
          {/* A picture of the name to VoiceOver: a plain box's label is not read, and the capitals were spelt out. */}
          <div class="auth__brand" role="img" aria-label="Tennis ID">
            TENNIS&nbsp;ID<i>.</i>
          </div>
          <div class="auth__content">
            <div class="auth__card" ref={cardRef}>
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function contentKey(mode: Mode): string {
  if (needsNewPassword.value && session.value) return 'new-password';
  if (pendingCode.value) return 'code';
  if (needsName.value) return 'name';
  return mode;
}

function AccountLink({ prompt, action, onClick }: { prompt: string; action: string; onClick: () => void }) {
  return (
    <p class="auth__switch">
      <span>{prompt}</span>{' '}
      <button type="button" onClick={onClick}>
        {action}
      </button>
    </p>
  );
}

function Notice({ notice, field }: { notice: AuthNotice | null; field: NoticeField | NoticeField[] }) {
  const fields = Array.isArray(field) ? field : [field];
  if (!notice || !fields.includes(notice.field)) return null;
  return (
    <p class={`notice${notice.isError ? ' notice--error' : ''}`} role={notice.isError ? 'alert' : 'status'}>
      {notice.text}
    </p>
  );
}

function PasswordInput({
  value,
  onInput,
  placeholder,
  autoComplete,
  id,
  invalid,
}: {
  value?: string;
  onInput: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  id: string;
  invalid?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div class="field">
      <label class="sr-only" for={id}>
        {placeholder}
      </label>
      <input
        id={id}
        type={(shown ? 'text' : 'password') as 'text'}
        name="password"
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        onInput={(e) => onInput(e.currentTarget.value)}
      />
      <button
        type="button"
        class="icon-btn icon-btn--bare icon-btn--sm field__end"
        aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}

function AccountForm({
  mode,
  setMode,
  email,
  setEmail,
}: {
  mode: 'signIn' | 'registration';
  setMode: (mode: Mode) => void;
  email: string;
  setEmail: (email: string) => void;
}) {
  const registration = mode === 'registration';
  const notice = accountNotice.value;
  const emailRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const autofillTimer = useRef<number | undefined>(undefined);
  const autofillPending = useRef(false);
  const autofillHandled = useRef(false);

  useEffect(() => {
    clearNotice();
    focusOnDesktop(emailRef.current);
    return () => window.clearTimeout(autofillTimer.current);
  }, [mode]);

  // Password AutoFill can update the two fields in separate events, or set their DOM values without an input event.
  const queueAutoSubmit = () => {
    if (registration || autofillHandled.current || !autofillPending.current) return;
    window.clearTimeout(autofillTimer.current);
    autofillTimer.current = window.setTimeout(() => {
      const form = formRef.current;
      if (!form || busy.value) return;
      const values = new FormData(form);
      if (emailProblem(String(values.get('email') ?? '')) || !values.get('password')) return;
      autofillHandled.current = true;
      if (form.contains(document.activeElement) && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      form.requestSubmit();
    }, 0);
  };

  const recognizeAutofill = (event: Event) => {
    if (registration || !(event.target instanceof HTMLInputElement)) return;
    const field = event.target;
    if (field.name === 'email') {
      queueAutoSubmit();
      return;
    }
    if (field.name !== 'password') return;
    const kind = (event as InputEvent).inputType;
    if (autofilled(field) || (event.isTrusted && event.type === 'input' &&
      (kind === 'insertReplacementText' || (!kind && field.value.length > 1)))) {
      // AutoFill leaves what it typed selected, handles and all, in the field that had the caret: the form is done,
      // so the caret is let go at once rather than when the form is sent.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && formRef.current?.contains(active)) {
        window.getSelection()?.removeAllRanges();
        active.blur();
      }
      autofillPending.current = true;
      queueAutoSubmit();
    } else if (event.type === 'input') {
      window.clearTimeout(autofillTimer.current);
      autofillPending.current = false;
      autofillHandled.current = false;
    }
  };

  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    window.clearTimeout(autofillTimer.current);
    autofillPending.current = false;
    const values = new FormData(event.currentTarget as HTMLFormElement);
    const address = String(values.get('email') ?? '').trim();
    const password = String(values.get('password') ?? '');
    setEmail(address);
    const problem = emailProblem(address) ?? (registration ? passwordProblem(password) : password ? null : COPY.emptyPassword);
    if (problem) {
      accountNotice.value = problem;
      return;
    }
    void submit(address, password, registration);
  };

  return (
    <form
      ref={formRef}
      class="auth__form"
      onSubmit={onSubmit}
      onInput={recognizeAutofill}
      onChange={recognizeAutofill}
      onAnimationStart={(event) => {
        if (event.animationName === 'auth-autofill') recognizeAutofill(event);
      }}
      noValidate
    >
      <h1 class="auth__title">{registration ? 'Регистрация' : 'Вход'}</h1>
      <div class="fields">
        <div class="field">
          <label class="sr-only" for="auth-email">
            Электронная почта
          </label>
          <input
            ref={emailRef}
            id="auth-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete={registration ? 'email' : 'username'}
            autoCapitalize="none"
            spellcheck={false}
            placeholder="Электронная почта"
            defaultValue={email}
            aria-invalid={notice?.field === 'email' || undefined}
            onInput={(e) => {
              setEmail((e.currentTarget as HTMLInputElement).value);
              settleNotice('email');
            }}
          />
        </div>
        <PasswordInput
          id="auth-password"
          placeholder="Пароль"
          autoComplete={registration ? 'new-password' : 'current-password'}
          invalid={notice?.field === 'password'}
          onInput={() => settleNotice('password')}
        />
      </div>
      <Notice notice={notice} field={['email', 'password', 'general', 'code']} />
      {!registration && (
        <button type="button" class="auth__forgot" onClick={() => setMode('recovery')}>
          Забыли пароль?
        </button>
      )}
      <div class="auth__actions">
        <Button type="submit" block busy={busy.value}>
          {registration ? 'Создать аккаунт' : 'Войти'}
        </Button>
        {registration ? (
          <AccountLink prompt="Уже есть аккаунт?" action="Войдите" onClick={() => setMode('signIn')} />
        ) : (
          <AccountLink prompt="Нет аккаунта?" action="Создайте его" onClick={() => setMode('registration')} />
        )}
        {registration && (
          <p class="auth__policy">
            Создавая аккаунт, вы подтверждаете, что ознакомились с{'\u00a0'}
            {/* A click opens the policy in its own tab; coming back, the link should not wear a keyboard focus ring. */}
            <a href="../privacy/" target="_blank" rel="noopener" onClick={(e) => e.detail > 0 && e.currentTarget.blur()}>
              политикой конфиденциальности
            </a>
          </p>
        )}
      </div>
    </form>
  );
}

function RecoveryForm({ email, setEmail, onBack }: { email: string; setEmail: (email: string) => void; onBack: () => void }) {
  const notice = accountNotice.value;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    clearNotice();
    focusOnDesktop(ref.current);
  }, []);
  const onSubmit = (event: Event) => {
    event.preventDefault();
    const address = email.trim();
    const problem = emailProblem(address);
    if (problem) {
      accountNotice.value = problem;
      return;
    }
    void requestRecovery(address);
  };
  return (
    <form class="auth__form" onSubmit={onSubmit} noValidate>
      <BackButton onClick={onBack} />
      <h1 class="auth__title">Восстановление пароля</h1>
      <div class="fields">
        <div class="field">
          <label class="sr-only" for="recovery-email">
            Электронная почта
          </label>
          <input
            ref={ref}
            id="recovery-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellcheck={false}
            placeholder="Электронная почта"
            value={email}
            aria-invalid={notice?.field === 'email' || undefined}
            onInput={(e) => {
              setEmail((e.currentTarget as HTMLInputElement).value);
              settleNotice('email');
            }}
          />
        </div>
      </div>
      <Notice notice={notice} field={['email', 'general']} />
      <div class="auth__actions">
        <Button type="submit" block busy={busy.value}>
          Получить код
        </Button>
      </div>
    </form>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" class="page__back auth__back" onClick={onClick}>
      <Icon name="chevronLeft" />
      Назад
    </button>
  );
}

const RESEND_AFTER_S = 60;

function CodeForm() {
  const pending = pendingCode.value;
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());
  const notice = accountNotice.value;
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!pending) return null;
  const wait = Math.min(RESEND_AFTER_S, Math.max(0, RESEND_AFTER_S - Math.floor((now - pending.sentAt) / 1000)));

  const send = (value: string) => {
    const problem = codeProblem(value);
    if (problem) {
      accountNotice.value = problem;
      return;
    }
    void verify(value);
  };

  return (
    <form
      class="auth__form"
      onSubmit={(e) => {
        e.preventDefault();
        send(code);
      }}
      noValidate
    >
      <BackButton onClick={dismissPendingCode} />
      <h1 class="auth__title">Проверьте почту</h1>
      <p class="auth__lead">
        Введите код, отправленный на <b>{pending.email}</b>
      </p>
      <div class="fields">
        <div class="field">
          <CodeInput
            id="auth-code"
            inputRef={ref}
            value={code}
            invalid={notice?.field === 'code' && notice.isError}
            onInput={(value) => {
              setCode(value);
              settleNotice('code');
            }}
            onComplete={(value) => {
              // A full code goes at once, as the app does when the last digit is typed.
              if (!busy.value) void verify(value);
            }}
          />
        </div>
      </div>
      <Notice notice={notice} field={['code', 'general']} />
      <div class="auth__actions">
        <Button type="submit" block busy={busy.value}>
          Подтвердить
        </Button>
        <button
          type="button"
          class="auth__resend"
          disabled={wait > 0 || busy.value}
          onClick={async () => {
            if (await resendCode()) setNow(Date.now());
          }}
        >
          {wait > 0 ? `Отправить повторно через ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : 'Отправить код повторно'}
        </button>
      </div>
    </form>
  );
}

function NameForm() {
  const meta = session.value?.user.user_metadata ?? {};
  const [first, setFirst] = useState<string>(String(meta.first_name ?? ''));
  const [last, setLast] = useState<string>(String(meta.last_name ?? ''));
  const [phone, setPhone] = useState<string>(meta.phone ? formatPhone(String(meta.phone)) : '');
  const notice = accountNotice.value;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    clearNotice();
    ref.current?.focus();
  }, []);

  const onSubmit = (event: Event) => {
    event.preventDefault();
    if (!first.trim() || !last.trim()) {
      accountNotice.value = COPY.nameRequired;
      return;
    }
    let normalized: string | null = null;
    if (!isBlankPhone(phone)) {
      normalized = normalizePhone(phone);
      if (!normalized) {
        accountNotice.value = COPY.badPhone;
        return;
      }
    }
    void savePlayerName(first, last, normalized);
  };

  return (
    <form class="auth__form" onSubmit={onSubmit} noValidate>
      <h1 class="auth__title">Как вас зовут?</h1>
      <div class="fields">
        <div class="field">
          <label class="sr-only" for="name-first">
            Имя
          </label>
          <input
            ref={ref}
            id="name-first"
            autoComplete="given-name"
            placeholder="Имя"
            value={first}
            aria-invalid={(notice?.field === 'name' && !first.trim()) || undefined}
            onInput={(e) => {
              setFirst((e.currentTarget as HTMLInputElement).value);
              settleNotice('name');
            }}
          />
        </div>
        <div class="field">
          <label class="sr-only" for="name-last">
            Фамилия
          </label>
          <input
            id="name-last"
            autoComplete="family-name"
            placeholder="Фамилия"
            value={last}
            aria-invalid={(notice?.field === 'name' && !last.trim()) || undefined}
            onInput={(e) => {
              setLast((e.currentTarget as HTMLInputElement).value);
              settleNotice('name');
            }}
          />
        </div>
        <div class="field">
          <label class="sr-only" for="name-phone">
            Телефон для связи
          </label>
          <input
            id="name-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Телефон для связи"
            value={phone}
            onInput={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              const next = isBlankPhone(input.value) ? input.value.trim() : formatPhone(input.value);
              input.value = next;
              setPhone(next);
              settleNotice('general');
            }}
          />
        </div>
      </div>
      <Notice notice={notice} field={['name', 'general']} />
      <div class="auth__actions">
        <Button type="submit" block busy={busy.value}>
          Продолжить
        </Button>
        <button type="button" class="auth__resend" onClick={() => void signOut()}>
          Выйти из аккаунта
        </button>
      </div>
    </form>
  );
}

function NewPasswordForm() {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  // The club's administrator with the authenticator app on: the server takes the new password once its code is in.
  const [secondStep, setSecondStep] = useState(false);
  const notice = accountNotice.value;
  useEffect(() => {
    clearNotice();
    document.getElementById('new-password')?.focus();
  }, []);
  const save = async () => {
    if ((await updatePassword(password)) === 'second-step') setSecondStep(true);
  };
  const onSubmit = (event: Event) => {
    event.preventDefault();
    const problem = passwordProblem(password) ?? (!repeat ? COPY.emptyRepeat : repeat !== password ? COPY.passwordsDiffer : null);
    if (problem) {
      accountNotice.value = problem;
      return;
    }
    void save();
  };
  if (secondStep) {
    return (
      <div class="auth__enter">
        <SecondStepForm
          onBack={() => {
            clearNotice();
            setSecondStep(false);
          }}
          onPassed={() => void save()}
        />
      </div>
    );
  }
  return (
    <form class="auth__form" onSubmit={onSubmit} noValidate>
      <BackButton onClick={() => void signOut()} />
      <h1 class="auth__title">Новый пароль</h1>
      <input type="email" autoComplete="username" value={session.value?.user.email ?? ''} hidden readOnly />
      <div class="fields">
        <PasswordInput
          id="new-password"
          value={password}
          placeholder="Новый пароль"
          autoComplete="new-password"
          invalid={notice?.field === 'password'}
          onInput={(value) => {
            setPassword(value);
            settleNotice('password');
          }}
        />
        <PasswordInput
          id="repeat-password"
          value={repeat}
          placeholder="Повторите пароль"
          autoComplete="new-password"
          invalid={notice?.field === 'repeatPassword'}
          onInput={(value) => {
            setRepeat(value);
            settleNotice('repeatPassword');
          }}
        />
      </div>
      <Notice notice={notice} field={['password', 'repeatPassword', 'general']} />
      <div class="auth__actions">
        <Button type="submit" block busy={busy.value}>
          Сохранить пароль
        </Button>
      </div>
    </form>
  );
}

// MARK: The second step of the club's administrators

/** The club's panel asks for the second step's code first: from a letter, or from the authenticator app. */
export function SecondStepScreen() {
  useEffect(() => {
    document.title = 'Вход — Tennis ID';
    clearNotice();
  }, []);
  return (
    <AuthFrame>
      <div class="auth__enter">
        <SecondStepForm />
      </div>
    </AuthFrame>
  );
}

function SecondStepForm({ onPassed, onBack }: { onPassed?: () => void; onBack?: () => void }) {
  // Undefined while the server is asked what the account has; null when it could not say, or the step is passed.
  const [step, setStep] = useState<SecondStep | null | undefined>(undefined);
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());
  // The letter's code no longer counts (old, or too many wrong tries): only a new letter helps.
  const [spent, setSpent] = useState(false);
  const notice = accountNotice.value;
  const ref = useRef<HTMLInputElement>(null);

  const prepare = async () => {
    setStep(undefined);
    setSpent(false);
    const next = await prepareSecondStep();
    if (!next && secondStepPassed.value) onPassed?.();
    return next;
  };

  useEffect(() => {
    let live = true;
    void prepare().then((next) => live && setStep(next));
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kind = step?.kind;
  useEffect(() => {
    // The code is all there is to type.
    if (kind === 'code' || kind === 'letter') ref.current?.focus();
  }, [kind]);

  const retry = async () => setStep(await prepare());

  const send = async (value: string) => {
    if (!step || step.kind === 'setup' || busy.value) return;
    const problem = codeProblem(value);
    if (problem) {
      accountNotice.value = problem;
      return;
    }
    const answer = await passSecondStep(step, value);
    if (answer === 'passed') {
      onPassed?.();
    } else if (answer === 'wrong' && step.kind === 'code') {
      // A code from the app lasts half a minute: the next try is a new code, typed from the start.
      setCode('');
      ref.current?.focus();
    } else if (answer === 'again') {
      setSpent(true);
    } else if (answer === 'app') {
      // The app was turned on meanwhile (from another device): its code is asked instead.
      await retry();
    }
  };

  const resend = async () => {
    if (!step || step.kind !== 'letter') return;
    const sentAt = await resendSecondStepLetter();
    if (sentAt === null) return;
    setStep({ ...step, sentAt });
    setSpent(false);
    setCode('');
    setNow(Date.now());
    ref.current?.focus();
  };

  const leave = (
    <button type="button" class="auth__resend" onClick={() => void signOut()}>
      Выйти из аккаунта
    </button>
  );

  if (step === undefined) {
    return (
      <div class="auth__form">
        {onBack && <BackButton onClick={onBack} />}
        <div class="auth__wait">
          <Spinner large />
        </div>
        <div class="auth__actions">{leave}</div>
      </div>
    );
  }

  if (step === null || step.kind === 'setup') {
    return (
      <div class="auth__form">
        {onBack && <BackButton onClick={onBack} />}
        <h1 class="auth__title">Вход в панель клуба</h1>
        <Notice notice={notice ?? COPY.serverError} field={['code', 'general']} />
        <div class="auth__actions">
          <Button block busy={busy.value} onClick={() => void retry()}>
            Повторить
          </Button>
          {leave}
        </div>
      </div>
    );
  }

  const letter = step.kind === 'letter' ? step : null;
  // The screen's clock may be read a moment before the letter's time: never more than the whole minute.
  const wait = letter ? Math.min(RESEND_AFTER_S, Math.max(0, RESEND_AFTER_S - Math.floor((now - letter.sentAt) / 1000))) : 0;

  return (
    <form
      class="auth__form"
      onSubmit={(e) => {
        e.preventDefault();
        void send(code);
      }}
      noValidate
    >
      {onBack && <BackButton onClick={onBack} />}
      <h1 class="auth__title">Код подтверждения</h1>
      {letter ? (
        <p class="auth__lead">
          Мы отправили код на <b>{letter.email}</b>
        </p>
      ) : (
        <p class="auth__lead">Введите 6 цифр из приложения-аутентификатора</p>
      )}
      <div class="fields">
        <div class="field">
          <CodeInput
            id="second-step-code"
            inputRef={ref}
            value={code}
            invalid={notice?.field === 'code' && notice.isError}
            onInput={(value) => {
              setCode(value);
              settleNotice('code');
            }}
            onComplete={(value) => {
              if (!spent) void send(value);
            }}
          />
        </div>
      </div>
      <Notice notice={notice} field={['code', 'general']} />
      <div class="auth__actions">
        <Button type="submit" block busy={busy.value} disabled={spent}>
          Подтвердить
        </Button>
        {letter && (
          <button type="button" class="auth__resend" disabled={(wait > 0 && !spent) || busy.value} onClick={() => void resend()}>
            {wait > 0 && !spent ? `Отправить повторно через ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : 'Отправить код повторно'}
          </button>
        )}
        {leave}
      </div>
    </form>
  );
}
