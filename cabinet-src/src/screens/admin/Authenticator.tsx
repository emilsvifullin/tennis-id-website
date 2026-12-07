import { useEffect, useRef, useState } from 'preact/hooks';
import {
  busy,
  codeProblem,
  confirmAuthenticator,
  COPY,
  loadSecondStepMethod,
  startAuthenticator,
  stopAuthenticator,
  usesAuthenticator,
  type SecondStep,
} from '../../lib/auth';
import { messageOf } from '../../lib/errors';
import { isIOS } from '../../lib/push';
import { navigate } from '../../lib/router';
import { Button, CodeInput, copyText, Row, Spinner, Toggle } from '../../ui/kit';
import { confirmBox, toast } from '../../ui/overlays';
import { SubPage } from './parts';

/**
 * The second step of signing in to the club's panel, in the settings. By default the code comes in a letter after the
 * password; the authenticator app is the stronger choice the administrator may turn on here, and off again.
 */
export function SecondStepSection() {
  const on = usesAuthenticator.value;
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    void loadSecondStepMethod();
  }, []);

  const change = async (next: boolean) => {
    if (next) {
      navigate('settings/authenticator');
      return;
    }
    const sure = await confirmBox('Выключить код из приложения?', 'Код для входа в панель клуба будет приходить на почту.', 'Выключить');
    if (!sure) return;
    setStopping(true);
    try {
      await stopAuthenticator();
      toast('Код из приложения выключен');
    } catch (error) {
      toast(messageOf(error), 'alert');
    } finally {
      setStopping(false);
    }
  };

  return (
    <section class="section">
      <h3 class="group__title">Вход в панель клуба</h3>
      <div class="group">
        <Row
          icon="shield"
          title="Код из приложения-аутентификатора"
          end={
            <Toggle
              label="Код из приложения-аутентификатора"
              checked={on === true}
              disabled={on === null || stopping}
              onChange={(next) => void change(next)}
            />
          }
        />
      </div>
      <p class="group__foot">
        Выключено — после пароля код приходит на почту. Включено — код берётся из приложения-аутентификатора, так надёжнее.
      </p>
    </section>
  );
}

/** «JBSW Y3DP EHPK 3PXP»: the key in blocks of four, easier to read and to type. */
const inBlocks = (secret: string) => secret.replace(/(.{4})(?=.)/g, '$1 ');

/**
 * The QR code of a new key as the server draws it (an SVG of squares, three units each), turned into one path of the
 * dark squares: drawn by the page itself, nothing is loaded from anywhere. Null if the drawing is not the expected one.
 */
function qrShape(svg: string): { size: number; path: string } | null {
  const size = Number(/<svg[^>]*?\swidth="(\d+)"/.exec(svg)?.[1]);
  const rows = new Map<number, number[][]>();
  for (const [, x, y, w, h] of svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" style="fill:black/g)) {
    const row = rows.get(Number(y)) ?? [];
    row.push([Number(x), Number(w), Number(h)]);
    rows.set(Number(y), row);
  }
  let path = '';
  for (const [y, squares] of rows) {
    squares.sort((a, b) => a[0] - b[0]);
    // Neighbours in a row become one bar: a few hundred shapes instead of a couple of thousand.
    for (let i = 0; i < squares.length; ) {
      const [x, , h] = squares[i];
      let end = x + squares[i][1];
      while (++i < squares.length && squares[i][0] === end) end += squares[i][1];
      path += `M${x} ${y}h${end - x}v${h}h${x - end}z`;
    }
  }
  return size > 0 && path ? { size, path } : null;
}

type Setup = Extract<SecondStep, { kind: 'setup' }>;

/** Turning the app on: a new key into the app, then its first code. */
export function AuthenticatorPage() {
  // Undefined while the key is made; a string when it could not be.
  const [setup, setSetup] = useState<Setup | string | undefined>(undefined);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  const start = () => {
    setSetup(undefined);
    startAuthenticator().then(setSetup, (e: unknown) => setSetup(messageOf(e)));
  };
  useEffect(() => {
    if (usesAuthenticator.value) {
      navigate('settings', { replace: true });
      return;
    }
    start();
  }, []);

  const send = async (value: string) => {
    if (typeof setup !== 'object' || busy.value) return;
    const problem = codeProblem(value);
    if (problem) {
      setError(problem.text);
      return;
    }
    setError(null);
    if (await confirmAuthenticator(setup.factorId, value)) {
      toast('Код из приложения включён');
      navigate('settings', { replace: true });
    } else {
      // A code from the app lasts half a minute: the next try is a new code, typed from the start.
      setError(COPY.wrongAppCode.text);
      setCode('');
      ref.current?.focus();
    }
  };

  const qr = typeof setup === 'object' ? qrShape(setup.qr) : null;
  const ios = isIOS();

  return (
    <SubPage title="Код из приложения" back="settings">
      {setup === undefined ? (
        <div class="auth__wait">
          <Spinner large />
        </div>
      ) : typeof setup === 'string' ? (
        <>
          <p class="admin-foot admin-foot--warn">{setup}</p>
          <Button block onClick={start}>
            Повторить
          </Button>
        </>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send(code);
          }}
        >
          <div class="totp">
            <p class="totp__step">
              {ios
                ? 'Добавьте ключ в «Пароли» или в другое приложение-аутентификатор.'
                : 'Отсканируйте QR-код камерой iPhone или в приложении-аутентификаторе.'}
            </p>
            {ios && (
              <a class="btn btn--chalk btn--block" href={setup.uri}>
                <span>Добавить в Пароли</span>
              </a>
            )}
            {qr && (
              <svg class="totp__qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR-код ключа" shape-rendering="crispEdges">
                <rect width={qr.size} height={qr.size} fill="#fff" />
                <path d={qr.path} fill="#000" />
              </svg>
            )}
            <p class="totp__step">Или введите ключ вручную:</p>
            <p class="totp__key" translate={false}>
              {inBlocks(setup.secret)}
            </p>
            <button
              type="button"
              class="link totp__copy"
              onClick={async () => {
                if (await copyText(setup.secret)) toast('Ключ скопирован');
              }}
            >
              Скопировать ключ
            </button>
            <p class="totp__step">Затем введите 6 цифр, которые покажет приложение.</p>
          </div>
          <div class="fields">
            <div class="field">
              <CodeInput
                id="authenticator-code"
                inputRef={ref}
                value={code}
                invalid={!!error}
                onInput={(value) => {
                  setCode(value);
                  setError(null);
                }}
                onComplete={(value) => void send(value)}
              />
            </div>
          </div>
          {error && <p class="admin-foot admin-foot--warn">{error}</p>}
          <div class="auth__actions">
            <Button type="submit" block busy={busy.value}>
              Включить
            </Button>
          </div>
        </form>
      )}
    </SubPage>
  );
}
