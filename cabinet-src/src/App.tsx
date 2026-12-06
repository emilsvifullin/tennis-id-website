import { useSignalEffect } from '@preact/signals';
import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  globalNotice,
  needsName,
  needsNewPassword,
  needsSecondStep,
  pendingCode,
  restoring,
  retrySession,
  session,
  signOut,
  unreachable,
  userId,
} from './lib/auth';
import { onRefresh } from './lib/refresh';
import { releaseSplash } from './lib/splash';
import { storage } from './lib/storage';
import { isAdmin, isInGroup, load, loadError, phase, profile, reset } from './state/cabinet';
import { Icon } from './ui/icons';
import { Button } from './ui/kit';
import { OverlayHost, toast } from './ui/overlays';
import { CabinetSkeleton } from './ui/skeletons';

/**
 * The cabinet's root, as the app's `LiveTennisHome`: signing in first; then the club's panel for an administrator,
 * the player's tabs for someone in a group, and the waiting page for someone not in one yet.
 */
export function App() {
  useSignalEffect(() => {
    const text = globalNotice.value;
    if (text) {
      toast(text);
      globalNotice.value = null;
    }
  });

  let content;
  if (restoring.value) content = <div class="boot" aria-hidden="true" />;
  // Signed in on this device, but the sign-in could not be renewed offline: not the sign-in form, a way back.
  else if (unreachable.value && !session.value)
    content = <LoadFailed title="Нет связи" text="Не удалось проверить вход: нет связи с сервером. Проверьте интернет и попробуйте ещё раз." onRetry={retrySession} />;
  else if (!session.value || pendingCode.value || needsName.value || needsNewPassword.value) content = <Area name="auth" />;
  else content = <Cabinet key={userId.value} />;

  return (
    <>
      {content}
      <OfflineBanner />
      <OverlayHost />
    </>
  );
}

const LAST_CABINET = 'tennis-last-cabinet';

function Cabinet() {
  useEffect(() => {
    void load();
    // The sign-in screen is ready to paint as soon as the session closes.
    void preload('auth').catch(() => undefined);
    // The screens the profile will most likely ask for come down while it loads, not after.
    preloadCabinet();
    // Back to the tab after a while: the cabinet catches up quietly, as the app does when it comes to the front.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    const off = onRefresh(() => load(true));
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      reset();
    };
  }, []);

  const ready = phase.value === 'ready' && profile.value;
  useEffect(() => {
    if (ready) storage.set(LAST_CABINET, isAdmin.value ? 'club' : isInGroup.value ? 'player' : 'waiting');
  }, [ready]);

  // Failed before anything could be shown, the profile itself or the player's schedule after it: say so, with «Повторить».
  if (phase.value === 'failed') return <LoadFailed />;
  if (!ready) return <CabinetSkeleton club={storage.get(LAST_CABINET) === 'club'} />;
  // The club's panel only after the second step of sign-in: nothing of it shows before the code is entered.
  if (needsSecondStep(isAdmin.value)) return <Area key="second-step" name="secondStep" />;
  // Keyed: a player added to a group while the waiting screen is open (or a role changed) gets the new area at once.
  if (isAdmin.value) return <Area key="admin" name="admin" />;
  if (isInGroup.value) return <Area key="player" name="player" />;
  return <Area key="waiting" name="waiting" />;
}

/**
 * Each part of the cabinet is its own file: someone signing in does not download the cabinet, a player never
 * downloads the club's panel, and the club never downloads the player's screens.
 */
const AREAS = {
  auth: () => import('./screens/auth/AuthScreen').then((m) => m.AuthScreen),
  secondStep: () => import('./screens/auth/AuthScreen').then((m) => m.SecondStepScreen),
  player: () => import('./screens/player/PlayerArea').then((m) => m.PlayerArea),
  waiting: () => import('./screens/player/WaitingScreen').then((m) => m.WaitingScreen),
  admin: () => import('./screens/admin/AdminArea').then((m) => m.AdminArea),
} satisfies Record<string, () => Promise<ComponentType>>;
type AreaName = keyof typeof AREAS;
const loaded = new Map<AreaName, ComponentType>();
const loading = new Map<AreaName, Promise<ComponentType>>();

/** The screen this browser last showed after sign-in: the one to fetch while the profile loads. */
function preloadCabinet(): void {
  const hint = storage.get(LAST_CABINET);
  void preload(hint === 'club' ? 'admin' : hint === 'waiting' ? 'waiting' : 'player').catch(() => undefined);
}

/** Called before the first render: whatever the first screen will be comes down alongside the session check. */
export function preloadFirstScreen(signedIn: boolean): void {
  if (signedIn) preloadCabinet();
  else void preload('auth').catch(() => undefined);
}

function preload(name: AreaName): Promise<ComponentType> {
  let promise = loading.get(name);
  if (!promise) {
    promise = AREAS[name]().then(
      (component) => (loaded.set(name, component), component),
      (error: unknown) => {
        loading.delete(name);
        throw error;
      },
    );
    loading.set(name, promise);
  }
  return promise;
}

function Area({ name }: { name: AreaName }) {
  const [Screen, setScreen] = useState<ComponentType | null>(() => loaded.get(name) ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (Screen) return;
    let live = true;
    preload(name)
      .then((component) => live && setScreen(() => component))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [name, Screen]);
  // The first real screen stands: the launch splash can let it in.
  useEffect(() => {
    if (Screen || failed) releaseSplash();
  }, [Screen, failed]);
  if (failed) return <LoadFailed text="Не удалось загрузить кабинет. Проверьте интернет и попробуйте ещё раз." onRetry={() => location.reload()} />;
  if (Screen) return <Screen />;
  return name === 'auth' || name === 'secondStep' ? <div class="boot" aria-hidden="true" /> : <CabinetSkeleton club={name === 'admin'} />;
}

function LoadFailed({ title = 'Не удалось загрузить', text, onRetry }: { title?: string; text?: string; onRetry?: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    document.title = `${title} — Tennis ID`;
    releaseSplash();
  }, [title]);
  return (
    <div class="fullstate">
      <div class="state" role="alert">
        <Icon name="offline" />
        <h1>{title}</h1>
        <p>{text ?? loadError.value}</p>
        <Button
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await (onRetry ? onRetry() : load());
            } finally {
              setBusy(false);
            }
          }}
        >
          Повторить
        </Button>
        <button type="button" class="btn btn--plain" onClick={() => void signOut()}>
          Выйти из аккаунта
        </button>
      </div>
    </div>
  );
}

/** «Нет связи» at the top while the browser is offline: what is shown is the last copy. */
function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (online) return null;
  return (
    <div class="offline" role="status">
      <Icon name="offline" />
      Нет связи с интернетом
    </div>
  );
}
