import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { createContext, Fragment } from 'preact';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon, type IconName } from './icons';

/**
 * Everything that opens over the page: sheets (a card from the bottom on a phone, a dialog on a wide screen),
 * the small confirmation alerts, menus and toasts. Each traps focus, closes on Esc and gives focus back.
 */

// MARK: Scroll lock and focus

let locks = 0;
function lockScroll(): () => void {
  locks += 1;
  // The scrollbar's room is kept by `scrollbar-gutter`, so hiding the scroll moves nothing.
  if (locks === 1) document.documentElement.style.overflow = 'hidden';
  return () => {
    locks -= 1;
    if (locks === 0) document.documentElement.style.overflow = '';
  };
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Open layers in the order they opened: the last one answers Esc and keeps Tab, wherever it sits in the DOM. */
const layerStack: HTMLElement[] = [];

/**
 * The browser's Back (and Android's back gesture) closes the topmost layer instead of leaving the page under it:
 * each layer adds a history entry at the same address, Back takes it away, closing the layer by other means takes
 * it away too.
 */
let layerCount = 0;
let ownPops = 0;
const backHandlers: { id: number; close: () => void }[] = [];
const layerOf = (state: unknown) => (state as { layer?: number } | null)?.layer ?? 0;
/**
 * Entries of layers that closed while another layer's entry lay over theirs (a menu item that opens an alert): they
 * could not be taken away then, and are stepped over once they come to the top, so no Back press is spent on nothing.
 */
const orphans = new Set<number>();
function stepOverOrphan(state: unknown): boolean {
  const at = layerOf(state);
  if (!orphans.delete(at)) return false;
  ownPops += 1;
  history.back();
  return true;
}
/**
 * A layer that opens while the entry of one just closed is still being taken away (an alert's «Изменить» opening a
 * sheet): `history.back()` is answered later, and an entry pushed before that is the one it takes away. The new
 * layer's entry waits until the page is back where the closed layer left it.
 */
const waitingPushes: { id: number; push: () => void }[] = [];
function pushWaiting(): void {
  while (ownPops === 0 && waitingPushes.length) waitingPushes.shift()?.push();
}
window.addEventListener('popstate', (event) => {
  if (ownPops > 0) {
    ownPops -= 1;
    if (!stepOverOrphan(event.state)) pushWaiting();
    return;
  }
  const at = layerOf(event.state);
  backHandlers.filter((h) => h.id > at).forEach((h) => h.close());
  if (stepOverOrphan(event.state)) return;
  // An entry of a layer no longer open, come to by Forward (closing a layer takes its entry away, and Safari keeps it
  // as the next one) or by Back after a reload: nothing to show there, so it is stepped over at once, and the next
  // Back is not spent on it.
  if (at > 0 && !backHandlers.some((h) => h.id === at)) {
    ownPops += 1;
    history.back();
    return;
  }
  pushWaiting();
});

/** Gives a layer its history entry: Back closes it, and closing it otherwise takes the entry away. */
export function useBackCloses(onBack: () => void): void {
  const close = useRef(onBack);
  close.current = onBack;
  useLayoutEffect(() => {
    const id = ++layerCount;
    const entry = { id, push: () => history.pushState({ layer: id }, '') };
    if (ownPops > 0) waitingPushes.push(entry);
    else entry.push();
    const handler = { id, close: () => close.current() };
    backHandlers.push(handler);
    return () => {
      backHandlers.splice(backHandlers.indexOf(handler), 1);
      const waiting = waitingPushes.indexOf(entry);
      // Closed by its own button, Esc or a tap outside: its history entry goes too, so Back means the page again.
      if (waiting >= 0) {
        waitingPushes.splice(waiting, 1);
      } else if (layerOf(history.state) === id) {
        ownPops += 1;
        history.back();
      } else if (layerOf(history.state) > id) {
        orphans.add(id);
      }
    };
  }, []);
}

/** Where each open layer gives focus back when it closes. */
const returnTo = new WeakMap<HTMLElement, HTMLElement | null>();

/**
 * The control last pressed. Safari does not focus a button on a click, so a layer opened by one would find only the
 * page's body focused and give the focus back to nothing; it goes back to the pressed control instead.
 */
let pressed: HTMLElement | null = null;
document.addEventListener('pointerdown', (event) => {
  pressed = event.target instanceof Element ? event.target.closest<HTMLElement>(FOCUSABLE) : null;
}, true);
function focusedOrPressed(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body) return active;
  return pressed?.isConnected ? pressed : null;
}

/** Keeps Tab inside the layer, closes it on Esc or Back and returns focus where it was when it closes. */
export function useLayer(ref: { current: HTMLElement | null }, onEscape: () => void, autoFocus = true): void {
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useBackCloses(() => escape.current());
  useLayoutEffect(() => {
    const before = focusedOrPressed();
    // Opened from inside another layer that is closing (an alert from a menu's item): once the item is gone, focus
    // goes back where that layer would have given it.
    const host = before ? layerStack.find((l) => l.contains(before)) : undefined;
    const fallback = host ? (returnTo.get(host) ?? null) : null;
    const unlock = lockScroll();
    const node = ref.current;
    const layer = (node?.closest('[data-layer]') as HTMLElement | null) ?? node;
    if (layer) {
      layerStack.push(layer);
      returnTo.set(layer, before);
    }
    if (node && autoFocus) {
      const first = node.querySelector<HTMLElement>('[data-autofocus]') ?? node;
      first.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (!node || !node.isConnected) return;
      // Only the topmost layer answers.
      if (layerStack[layerStack.length - 1] !== layer) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        escape.current();
      } else if (event.key === 'Tab') {
        const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!items.length) return;
        // The layer moves the focus itself: Safari's own Tab skips buttons (unless set otherwise in its settings), and
        // from an alert's first button it would leave the alert for the page behind.
        event.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const step = event.shiftKey ? -1 : 1;
        const next = at < 0 ? (event.shiftKey ? items.length - 1 : 0) : (at + step + items.length) % items.length;
        items[next].focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (layer) layerStack.splice(layerStack.lastIndexOf(layer), 1);
      unlock();
      // Only a layer that still holds the focus gives it back: one that closed after another opened over it (the
      // menu fading out under its alert) must not pull the focus out of the newer one.
      const active = document.activeElement;
      const holds = !active || active === document.body || !!layer?.contains(active) || !active.isConnected;
      if (!holds) return;
      const target = before?.isConnected ? before : fallback?.isConnected ? fallback : null;
      target?.focus({ preventScroll: true });
    };
  }, [autoFocus, ref]);
}

/** Plays the closing animation, then reports the layer closed. */
function useLeaving(onClosed: () => void, ms = 220): [boolean, () => void] {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onClosed);
  done.current = onClosed;
  const leave = useCallback(() => {
    setLeaving((was) => {
      if (!was) {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.setTimeout(() => done.current(), reduced ? 0 : ms);
      }
      return true;
    });
  }, [ms]);
  return [leaving, leave];
}

// MARK: Sheet

interface SheetApi {
  /** Closes the sheet with its animation. */
  dismiss: () => void;
}
const SheetContext = createContext<SheetApi>({ dismiss: () => undefined });
export const useSheet = () => useContext(SheetContext);

export interface SheetProps {
  title?: string;
  onClose: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  wide?: boolean;
  /** A photo behind the sheet's top, as the app's training card has. */
  wallpaper?: string;
  /** Something at the top left instead of nothing: a back button, a «Готово». */
  leading?: ComponentChildren;
  trailing?: ComponentChildren;
  label?: string;
}

export function Sheet({ title, onClose, children, footer, wide, wallpaper, leading, trailing, label }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [leaving, leave] = useLeaving(onClose, 240);
  useLayer(ref, leave);
  const style = wallpaper
    ? {
        backgroundImage: `linear-gradient(to bottom, rgba(18,18,17,0.35) 0, rgba(18,18,17,0.75) 160px, #121211 340px), url(${wallpaper})`,
      }
    : undefined;
  return createPortal(
    <div
      class={`overlay${leaving ? ' is-leaving' : ''}`}
      data-layer
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
    >
      <div
        ref={ref}
        class={`sheet${wide ? ' sheet--wide' : ''}${wallpaper ? ' sheet--wallpaper' : ''}`}
        style={style}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? title}
        tabIndex={-1}
      >
        <div class="sheet__grab" aria-hidden="true" />
        <div class="sheet__bar">
          <div>{leading}</div>
          {title ? <h2>{title}</h2> : <span />}
          <div style={{ justifySelf: 'end' }}>
            {trailing ?? (
              <button type="button" class="icon-btn icon-btn--sm" onClick={leave} aria-label="Закрыть">
                <Icon name="close" />
              </button>
            )}
          </div>
        </div>
        <SheetContext.Provider value={{ dismiss: leave }}>
          <div class="sheet__body">{children}</div>
          {footer && <div class="sheet__foot">{footer}</div>}
        </SheetContext.Provider>
      </div>
    </div>,
    document.body,
  );
}

// MARK: Alerts

export interface AlertAction {
  label: string;
  role?: 'cancel' | 'destructive' | 'default';
}

interface AlertRequest {
  title: string;
  message?: string;
  actions: AlertAction[];
  resolve: (index: number | null) => void;
}

const alerts = signal<AlertRequest[]>([]);

/** An alert with buttons, as `UIAlertController`: answers the index of the button, or null when dismissed. */
export function alertBox(title: string, message: string | undefined, actions: AlertAction[]): Promise<number | null> {
  return new Promise((resolve) => {
    alerts.value = [...alerts.value, { title, message, actions, resolve }];
  });
}

/** «Отменить запись?» — yes or no. */
export async function confirmBox(title: string, message: string | undefined, action: string, destructive = true, cancel = 'Отмена'): Promise<boolean> {
  const answer = await alertBox(title, message, [
    { label: cancel, role: 'cancel' },
    { label: action, role: destructive ? 'destructive' : 'default' },
  ]);
  return answer === 1;
}

/** A message with one button. */
export async function infoBox(title: string, message?: string): Promise<void> {
  await alertBox(title, message, [{ label: 'OK', role: 'default' }]);
}

function AlertView({ request }: { request: AlertRequest }) {
  const ref = useRef<HTMLDivElement>(null);
  const finish = (index: number | null) => {
    alerts.value = alerts.value.filter((a) => a !== request);
    request.resolve(index);
  };
  useLayer(ref, () => finish(null));
  const row = request.actions.length === 2;
  return (
    <div class="overlay overlay--center" data-layer>
      <div ref={ref} class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="alert-title" aria-describedby={request.message ? 'alert-text' : undefined} tabIndex={-1}>
        <h2 id="alert-title">{request.title}</h2>
        {request.message && <p id="alert-text">{request.message}</p>}
        <div class={`dialog__actions${row ? ' dialog__actions--row' : ''}`}>
          {/* The safe answer takes the focus, as on iOS. */}
          {request.actions.map((a, i) => (
            <button
              key={a.label}
              type="button"
              class={`btn ${a.role === 'destructive' ? 'btn--glass btn--danger' : a.role === 'cancel' ? 'btn--glass' : 'btn--clay'}`}
              data-autofocus={a.role === 'cancel' || request.actions.length === 1 ? true : undefined}
              onClick={() => finish(i)}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// MARK: Menu

export interface MenuItem {
  label: string;
  icon?: IconName;
  danger?: boolean;
  /** A line before the item. */
  separated?: boolean;
  /** The item is the current choice: a select's menu marks it and opens on it. */
  checked?: boolean;
  run: () => void;
}

interface MenuRequest {
  id: number;
  x: number;
  y: number;
  /** The anchor's bottom edge: the menu opens below it, or above when there is no room. */
  below: number;
  items?: MenuItem[];
  /** In place of items: a calendar, a time picker. Given the way to close itself. */
  content?: (close: () => void) => ComponentChildren;
  align: 'start' | 'end';
  /** At least the anchor's width, for a select's list. */
  minWidth?: number;
  label?: string;
  leaving?: boolean;
}

const menu = signal<MenuRequest | null>(null);
let menuId = 0;

function anchorOf(anchor: HTMLElement | { x: number; y: number }, align: 'start' | 'end') {
  if (anchor instanceof HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    return { x: align === 'end' ? rect.right : rect.left, y: rect.top, below: rect.bottom + 6 };
  }
  return { x: anchor.x, y: anchor.y, below: anchor.y + 4 };
}

/** Opens a menu next to an element (a «⋯» button) or a point (a long press). */
export function openMenu(anchor: HTMLElement | { x: number; y: number }, items: MenuItem[], align: 'start' | 'end' = 'end', minWidth?: number): void {
  menu.value = { id: ++menuId, ...anchorOf(anchor, align), items, align, minWidth };
}

/** Opens a small card of its own under an element: a calendar, a time picker. */
export function openPopover(anchor: HTMLElement, content: (close: () => void) => ComponentChildren, align: 'start' | 'end' = 'start', label?: string): void {
  menu.value = { id: ++menuId, ...anchorOf(anchor, align), content, align, label };
}

/** Closes the open menu or popover with its animation. */
export function closeMenu(): void {
  const open = menu.value;
  if (!open || open.leaving) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    menu.value = null;
    return;
  }
  menu.value = { ...open, leaving: true };
  window.setTimeout(() => {
    if (menu.value?.id === open.id) menu.value = null;
  }, 150);
}

function MenuView({ request }: { request: MenuRequest }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  useLayer(ref, closeMenu, false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = request.align === 'end' ? request.x - w : request.x;
    left = Math.min(Math.max(12, left), vw - w - 12);
    let top = request.below;
    const above = top + h > vh - 12 && request.y - h - 6 > 12;
    if (above) top = request.y - h - 6;
    else top = Math.max(12, Math.min(top, vh - h - 12));
    setPos({ left, top, above });
    // A select's list opens on its current choice, scrolled to the middle when the list is long.
    const current = node.querySelector<HTMLElement>('[aria-checked="true"]');
    if (current) node.scrollTop = current.offsetTop - node.clientHeight / 2 + current.offsetHeight / 2;
    (current ?? node.querySelector<HTMLElement>('[data-autofocus]') ?? node.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }, [request.align, request.below, request.x, request.y]);
  const onKey = (event: KeyboardEvent) => {
    if (!request.items || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  };
  const select = request.items?.some((item) => item.checked !== undefined);
  return (
    <div class="overlay overlay--menu" style={{ background: 'transparent', animation: 'none' }} data-layer onPointerDown={(e) => e.target === e.currentTarget && closeMenu()}>
      <div
        ref={ref}
        class={`menu-pop${request.content ? ' menu-pop--card' : ''}${request.leaving ? ' is-leaving' : ''}`}
        role={request.content ? 'dialog' : select ? 'listbox' : 'menu'}
        aria-label={request.label}
        style={{
          left: `${pos?.left ?? -9999}px`,
          top: `${pos?.top ?? -9999}px`,
          minWidth: request.minWidth ? `${Math.max(request.minWidth, 200)}px` : undefined,
          transformOrigin: `${pos?.above ? 'bottom' : 'top'} ${request.align === 'end' ? 'right' : 'left'}`,
        }}
        onKeyDown={onKey}
      >
        {request.content
          ? request.content(closeMenu)
          : request.items?.map((item, i) => (
              <Fragment key={item.label}>
                {item.separated && <hr />}
                <button
                  type="button"
                  role={select ? 'option' : 'menuitem'}
                  aria-checked={select ? !!item.checked : undefined}
                  aria-selected={select ? !!item.checked : undefined}
                  class={`${item.danger ? 'is-danger' : ''}${item.checked ? ' is-checked' : ''}`.trim() || undefined}
                  style={{ '--i': i } as Record<string, number>}
                  onClick={() => {
                    closeMenu();
                    item.run();
                  }}
                >
                  <span>{item.label}</span>
                  {item.checked ? <Icon name="check" class="menu-pop__check" /> : item.icon && <Icon name={item.icon} />}
                </button>
              </Fragment>
            ))}
      </div>
    </div>
  );
}

// MARK: Toasts

interface Toast {
  id: number;
  text: string;
  icon: IconName;
  leaving: boolean;
  /** Down from the top: a sheet was open when it came, its buttons where the toasts stand. */
  top: boolean;
}

const toasts = signal<Toast[]>([]);
let toastId = 0;

/** A short line at the bottom that goes away by itself: «Скопировано», «Сохранено». One at a time. */
export function toast(text: string, icon: IconName = 'check'): void {
  const id = ++toastId;
  // Where it stands is settled once, when it comes, and kept: a toast that went from the top to the bottom the moment
  // its sheet closed jumped across the screen while it was being read. Looked at after the page has taken in what
  // was done with the toast (a sheet closed on «Сохранить» is leaving by then, not open).
  window.setTimeout(() => {
    const top = !!document.querySelector('.overlay:not(.is-leaving) > .sheet');
    // The new one takes the place of any still shown, as iOS's own notices do: stacked, the one before was pushed
    // up by the new one under it, a jump across the screen while it was being read.
    toasts.value = [{ id, text, icon, leaving: false, top }];
  }, 0);
  window.setTimeout(() => {
    toasts.value = toasts.value.map((t) => (t.id === id ? { ...t, leaving: true } : t));
    window.setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id);
    }, 220);
  }, 3200);
}

// MARK: Host

/** Renders the alerts, menus and toasts once, at the root of the cabinet. */
export function OverlayHost() {
  const top = alerts.value[0];
  const openMenuRequest = menu.value;
  useEffect(() => {
    const close = () => {
      menu.value = null;
    };
    // A phone's keyboard resizing the page is no reason to drop a picker.
    const onResize = () => {
      if (!(document.activeElement instanceof HTMLInputElement)) close();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('hashchange', close);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('hashchange', close);
    };
  }, []);
  return (
    <>
      {openMenuRequest && <MenuView key={openMenuRequest.id} request={openMenuRequest} />}
      {top && <AlertView key={top.title} request={top} />}
      <div role="status" aria-live="polite">
        {[false, true].map((top) => (
          <div key={String(top)} class={top ? 'toasts toasts--top' : 'toasts'}>
            {toasts.value
              .filter((t) => t.top === top)
              .map((t) => (
                <div key={t.id} class={`toast${t.leaving ? ' is-leaving' : ''}`}>
                  <Icon name={t.icon} />
                  <span>{t.text}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
    </>
  );
}
