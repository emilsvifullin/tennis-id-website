import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { CODE_LENGTH, codeProblem, confirmEmailChange, emailProblem, requestEmailChange, session, signOut, userId } from '../../lib/auth';
import { removeFolder, rpc, upload } from '../../lib/backend';
import { ApiError, messageOf, toApiError } from '../../lib/errors';
import { formatPhone, isBlankPhone, maskEmail, normalizePhone } from '../../lib/format';
import { fullName } from '../../lib/models';
import { load, profile, saveProfile, setAvatar } from '../../state/cabinet';
import { Icon } from '../../ui/icons';
import { Avatar, Button, Row, Spinner } from '../../ui/kit';
import { alertBox, confirmBox, infoBox, Sheet, toast, useSheet } from '../../ui/overlays';

/**
 * The account's own settings, the same for a player and the club's administrator: the photo and the name, the
 * address for signing in (changed with a code), the privacy policy and deleting the account, installing the cabinet
 * on the home screen, signing out.
 */

// MARK: The photo and the name

/** A square JPEG of the photo's middle, small enough for an avatar. */
async function squareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(640, side);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('jpeg'))), 'image/jpeg', 0.86));
}

export function ProfileHeader() {
  const me = profile.value;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const name = fullName(me, 'Профиль');

  const change = async (file: File | null) => {
    setBusy(true);
    try {
      if (file) {
        const blob = await squareJpeg(file);
        const path = `${me.id}/avatar-${crypto.randomUUID().slice(0, 8)}.jpg`;
        await upload(path, blob, 'image/jpeg');
        await setAvatar(path);
      } else {
        await setAvatar(null);
      }
    } catch (error) {
      void infoBox(file ? 'Не удалось сохранить фото' : 'Не удалось удалить фото', error instanceof DOMException || (error as Error)?.message === 'canvas' ? 'Не удалось открыть фото. Попробуйте выбрать его ещё раз.' : messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    if (!me.avatar_path) {
      input.current?.click();
      return;
    }
    const choice = await alertBox('Фото профиля', undefined, [
      { label: 'Выбрать новое фото', role: 'default' },
      { label: 'Удалить фотографию', role: 'destructive' },
      { label: 'Отмена', role: 'cancel' },
    ]);
    if (choice === 0) input.current?.click();
    if (choice === 1) void change(null);
  };

  return (
    <div class="me">
      <button type="button" class="me__photo" onClick={() => void pick()} aria-label="Изменить фотографию" disabled={busy}>
        <Avatar name={name} path={me.avatar_path} size={96} />
        <span class="me__badge" aria-hidden="true">
          {busy ? <Spinner /> : <Icon name="camera" />}
        </span>
      </button>
      <h2 class="me__name" data-bar-title>{name}</h2>
      {/* Without a name the address is the title already: it is not said twice. */}
      {(() => {
        const shown = name === me.email ? null : me.email;
        const line = me.role === 'admin' ? ['Администратор', shown].filter(Boolean).join(' · ') : shown;
        return line ? <p class="me__email">{line}</p> : null;
      })()}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const el = e.currentTarget as HTMLInputElement;
          const file = el.files?.[0];
          el.value = '';
          if (file) void change(file);
        }}
      />
    </div>
  );
}

/** Имя, фамилия и телефон: shown as rows, changed in place with «Изменить» → «Сохранить», as in the app. */
export function ProfileFields() {
  const me = profile.value;
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  if (!me) return null;

  const start = () => {
    setFirst(me.first_name);
    setLast(me.last_name);
    setPhone(me.phone ? formatPhone(me.phone) : '');
    setError(null);
    setEditing(true);
    requestAnimationFrame(() => firstRef.current?.focus());
  };

  const save = async (event: Event) => {
    event.preventDefault();
    if (!first.trim() || !last.trim()) {
      setError('Укажите имя и фамилию.');
      return;
    }
    let normalized = '';
    if (!isBlankPhone(phone)) {
      const n = normalizePhone(phone);
      if (!n) {
        setError('Проверьте номер телефона.');
        return;
      }
      normalized = n;
    }
    setBusy(true);
    try {
      await saveProfile(first.trim(), last.trim(), normalized);
      setEditing(false);
      toast('Сохранено');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="section" aria-labelledby="profile-title">
      <div class="split group__title-row">
        <h2 class="group__title" id="profile-title">
          Профиль
        </h2>
        {editing ? (
          <button key="cancel" type="button" class="link swap-word" onClick={() => setEditing(false)}>
            Отмена
          </button>
        ) : (
          <button key="edit" type="button" class="link swap-word" onClick={start}>
            Изменить
          </button>
        )}
      </div>
      {editing ? (
        <form key="edit" class="swap-in" onSubmit={save} noValidate>
          <div class="fields">
            <LabeledInput id="me-first" label="Имя" value={first} onInput={setFirst} autoComplete="given-name" inputRef={firstRef} />
            <LabeledInput id="me-last" label="Фамилия" value={last} onInput={setLast} autoComplete="family-name" />
            <LabeledInput
              id="me-phone"
              label="Телефон"
              value={phone}
              type="tel"
              placeholder="+7 900 000-00-00"
              autoComplete="tel"
              onInput={(v) => setPhone(isBlankPhone(v) ? v.trim() : formatPhone(v))}
            />
          </div>
          {error && (
            <p class="notice notice--error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" block busy={busy} class="section__action swap-rise">
            Сохранить
          </Button>
        </form>
      ) : (
        <div key="view" class="group swap-in">
          <Row title="Имя" value={me.first_name || '—'} />
          <Row title="Фамилия" value={me.last_name || '—'} />
          <Row title="Телефон для связи" value={me.phone ? formatPhone(me.phone) : 'Не указан'} />
          <EmailRow />
        </div>
      )}
    </section>
  );
}

export function LabeledInput({
  id,
  label,
  value,
  onInput,
  type = 'text',
  placeholder,
  autoComplete,
  inputRef,
  inputMode,
}: {
  id: string;
  label: string;
  value: string;
  onInput: (value: string) => void;
  type?: 'text' | 'tel' | 'email';
  placeholder?: string;
  autoComplete?: string;
  inputRef?: { current: HTMLInputElement | null };
  inputMode?: 'text' | 'tel' | 'email' | 'numeric';
}) {
  return (
    <div class="field field--labeled">
      <label for={id}>{label}</label>
      <input
        id={id}
        ref={inputRef}
        type={type as 'text'}
        value={value}
        placeholder={placeholder ?? label}
        autoComplete={autoComplete}
        inputMode={inputMode}
        onInput={(e) => onInput((e.currentTarget as HTMLInputElement).value)}
      />
    </div>
  );
}

// MARK: The address for signing in

const changingEmail = signal(false);

export function EmailRow() {
  const email = profile.value?.email ?? session.value?.user.email ?? '';
  return (
    <>
      <Row
        title="Почта для входа"
        chevron
        onClick={async () => {
          const answer = await alertBox(maskEmail(email), 'На эту почту приходят коды для входа.', [
            { label: 'Отмена', role: 'cancel' },
            { label: 'Изменить', role: 'default' },
          ]);
          if (answer === 1) changingEmail.value = true;
        }}
      />
      {changingEmail.value && <EmailChangeSheet onClose={() => (changingEmail.value = false)} />}
    </>
  );
}

function EmailChangeSheet({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  return (
    <Sheet title={step === 'email' ? 'Новая почта' : 'Проверьте почту'} onClose={onClose}>
      {step === 'email' ? (
        <NewEmail
          email={email}
          setEmail={setEmail}
          onSent={() => setStep('code')}
        />
      ) : (
        <EmailCode email={email.trim()} onBack={() => setStep('email')} />
      )}
    </Sheet>
  );
}

function NewEmail({ email, setEmail, onSent }: { email: string; setEmail: (v: string) => void; onSent: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      class="sheet-form"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const problem = emailProblem(email);
        if (problem) return setError(problem.text);
        if (email.trim().toLowerCase() === (profile.value?.email ?? '').toLowerCase()) return setError('Это ваша текущая почта.');
        setBusy(true);
        try {
          await requestEmailChange(email.trim());
          onSent();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div class="fields">
        <div class="field">
          <label class="sr-only" for="new-email">
            Электронная почта
          </label>
          <input
            ref={ref}
            id="new-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellcheck={false}
            placeholder="Электронная почта"
            value={email}
            onInput={(e) => {
              setEmail((e.currentTarget as HTMLInputElement).value);
              setError(null);
            }}
          />
        </div>
      </div>
      {error && (
        <p class="notice notice--error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" block busy={busy}>
        Получить код
      </Button>
    </form>
  );
}

function EmailCode({ email, onBack }: { email: string; onBack: () => void }) {
  const sheet = useSheet();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentAt, setSentAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const wait = Math.max(0, 60 - Math.floor((now - sentAt) / 1000));

  const confirm = async (value: string) => {
    const problem = codeProblem(value);
    if (problem) return setError(problem.text);
    setBusy(true);
    try {
      await confirmEmailChange(email, value);
      await load(true);
      toast('Почта изменена');
      sheet.dismiss();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      class="sheet-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void confirm(code);
      }}
    >
      <p class="lead">
        Код отправлен на <b class="nowrap">{email}</b>
      </p>
      <div class="fields">
        <div class="field">
          <label class="sr-only" for="email-code">
            Код
          </label>
          <input
            ref={ref}
            id="email-code"
            class="auth__code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH}
            placeholder="Код"
            value={code}
            onInput={(e) => {
              const value = (e.currentTarget as HTMLInputElement).value.replace(/\D/g, '').slice(0, CODE_LENGTH);
              (e.currentTarget as HTMLInputElement).value = value;
              setCode(value);
              setError(null);
              if (value.length === CODE_LENGTH && !busy) void confirm(value);
            }}
          />
        </div>
      </div>
      {error && (
        <p class="notice notice--error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" block busy={busy}>
        Подтвердить
      </Button>
      <button
        type="button"
        class="auth__resend"
        disabled={wait > 0}
        onClick={async () => {
          try {
            await requestEmailChange(email);
            setSentAt(Date.now());
            toast('Новый код отправлен');
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        {wait > 0 ? `Отправить код ещё раз через 0:${String(wait).padStart(2, '0')}` : 'Отправить код ещё раз'}
      </button>
      <button type="button" class="btn btn--plain btn--block" onClick={onBack}>
        Другая почта
      </button>
    </form>
  );
}

// MARK: Privacy

export function PrivacySection({ club }: { club?: boolean }) {
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    const yes = await confirmBox('Удалить аккаунт?', club ? 'Профиль и доступ к кабинету клуба будут удалены. Это нельзя отменить.' : 'Профиль, абонементы и переписка будут удалены. Это нельзя отменить.', 'Удалить');
    if (!yes) return;
    setBusy(true);
    try {
      const id = userId.value;
      // The player's photos and files go first: nothing of theirs stays in the club's storage. If they cannot be
      // removed, the account is not deleted either (as when the club deletes one, state/admin.ts).
      if (id && !club) {
        await removeFolder(id).catch((error: unknown) => {
          const failure = toApiError(error);
          throw failure.code === 'network' ? failure : new ApiError('storage', 'Не удалось удалить фото и файлы из переписки, аккаунт не тронут. Попробуйте ещё раз.');
        });
      }
      await rpc('tennis_delete_account');
      await signOut();
      toast('Аккаунт удалён');
    } catch (error) {
      void infoBox('Не удалось удалить аккаунт', messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section class="section" aria-labelledby="privacy-title">
      <h2 class="group__title" id="privacy-title">
        Конфиденциальность
      </h2>
      <div class="group">
        <Row icon="shield" title="Политика конфиденциальности" chevron external href="../privacy/" />
        <button type="button" class="row row--danger" disabled={busy} onClick={() => void remove()}>
          {busy ? <Spinner /> : 'Удалить аккаунт'}
        </button>
      </div>
    </section>
  );
}

// MARK: Installing and leaving

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const installPrompt = signal<InstallPrompt | null>(null);
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt.value = event as InstallPrompt;
});
window.addEventListener('appinstalled', () => (installPrompt.value = null));

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** «На экран «Домой»»: the browser's own install prompt, or how to do it on an iPhone. */
export function InstallSection() {
  if (standalone()) return null;
  const prompt = installPrompt.value;
  if (!prompt && !isIOS()) return null;
  return (
    <section class="section">
      <div class="group">
    <Row
      icon="install"
      title="Установить на экран «Домой»"
      sub="Кабинет откроется как приложение"
      chevron
      onClick={async () => {
        if (prompt) {
          await prompt.prompt();
          await prompt.userChoice.catch(() => undefined);
          installPrompt.value = null;
        } else {
          void infoBox('На экран «Домой»', 'В Safari нажмите «Поделиться» внизу экрана, затем «На экран „Домой“». Кабинет откроется как приложение — с уведомлениями о сообщениях клуба.');
        }
      }}
    />
      </div>
    </section>
  );
}

export function SignOutSection() {
  return (
    <section class="section">
      <div class="group">
        <button
          type="button"
          class="row row--danger"
          onClick={async () => {
            if (await confirmBox('Выйти из аккаунта?', undefined, 'Выйти')) void signOut();
          }}
        >
          Выйти
        </button>
      </div>
    </section>
  );
}
