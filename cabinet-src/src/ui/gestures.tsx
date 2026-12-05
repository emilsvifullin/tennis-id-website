import { useEffect, useRef, useState } from 'preact/hooks';
import { refreshAll, standalone } from '../lib/refresh';

/**
 * The phone's own gestures for the cabinet on a home screen, where no browser stands around the page: pulling the
 * page down at its top fetches it again, and a swipe from the left edge goes back, as in the app.
 */

/** A sheet, a menu or the keyboard is up: the touch is theirs, not the page's. */
function covered(): boolean {
  return !!document.querySelector('[data-layer]') || document.documentElement.classList.contains('has-keyboard');
}

/** Covered, or a conversation fills the screen and scrolls on its own: the page itself is not being pulled. */
function busyScreen(): boolean {
  return covered() || !!document.querySelector('.shell--chat, .standalone-chat');
}

/** The touch began in a list of its own that is scrolled away from its top: the pull belongs to that list. */
function insideScrolled(target: EventTarget | null): boolean {
  for (let node = target instanceof Element ? target : null; node && node !== document.body; node = node.parentElement) {
    if (node.scrollTop > 0) return true;
  }
  return false;
}

/** How far the finger has to pull, in points, before letting go fetches the page again. */
const PULL = 72;

/**
 * Pull to refresh, as on iOS: at the top of the page a pull down draws a ring in a small glass circle; past the
 * mark it is full, and letting go turns it into a spinner while the cabinet catches up.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    let start: { x: number; y: number } | null = null;
    let armed = false;
    let distance = 0;

    const onStart = (event: TouchEvent) => {
      start = null;
      armed = false;
      distance = 0;
      if (busyRef.current || event.touches.length !== 1 || window.scrollY > 0 || busyScreen() || insideScrolled(event.target)) return;
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      const dy = touch.clientY - start.y;
      const dx = touch.clientX - start.x;
      if (!armed) {
        // Up, or more across than down: a scroll or a swipe, not a pull.
        if (dy < -6 || Math.abs(dx) > Math.max(10, dy)) start = null;
        else if (dy > 10) armed = true;
        if (!armed) return;
      }
      if (window.scrollY > 0) {
        start = null;
        setPull(0);
        return;
      }
      distance = Math.max(0, dy);
      setPull(distance);
    };
    const onEnd = () => {
      if (!start) return;
      start = null;
      const reached = armed && distance >= PULL;
      armed = false;
      setPull(0);
      if (!reached) return;
      busyRef.current = true;
      setBusy(true);
      // The spinner shows for a moment even when the answer is instant, so the pull visibly did something.
      void Promise.all([refreshAll(), new Promise((resolve) => window.setTimeout(resolve, 700))]).finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  const progress = busy ? 1 : Math.min(1, pull / PULL);
  // The ring follows the finger down at half its pace, as the page does in the phone's rubber band.
  const offset = busy ? 0 : Math.min(pull, PULL * 1.6) * 0.5 - 36;
  const shown = busy || pull > 0;
  return (
    <div
      class={`ptr${shown ? ' is-on' : ''}${busy ? ' is-busy' : ''}${progress >= 1 ? ' is-ready' : ''}`}
      style={{ transform: `translate(-50%, ${offset}px)`, opacity: busy ? 1 : Math.min(1, pull / 24) }}
      role="status"
      aria-live="polite"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8" pathLength="100" style={{ strokeDasharray: `${busy ? 72 : progress * 92} 100` }} />
      </svg>
      <span class="sr-only">{busy ? 'Обновляется' : ''}</span>
    </div>
  );
}

/** The left edge the swipe back starts from, as wide as the phone's own. */
const EDGE = 24;

/** Set while a swipe back is finishing: the page it goes back to appears in place, without the usual slide. */
export let swipedBack = false;
export function clearSwipedBack(): void {
  swipedBack = false;
}

/**
 * A swipe from the left edge takes the page back, as a navigation stack does on iOS: the page follows the finger
 * and, let go past a third of the screen or with a flick, slides away while the page under it appears.
 * Only on a home screen: in Safari the same swipe is the browser's own «back».
 */
export function useEdgeBack(view: { current: HTMLDivElement | null }): void {
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    let start: { x: number; y: number; t: number } | null = null;
    let back: HTMLAnchorElement | null = null;
    let active = false;
    let dx = 0;

    const reset = () => {
      start = null;
      back = null;
      active = false;
      dx = 0;
    };
    const onStart = (event: TouchEvent) => {
      reset();
      if (!standalone() || event.touches.length !== 1 || covered()) return;
      const touch = event.touches[0];
      if (touch.clientX > EDGE) return;
      back = document.querySelector<HTMLAnchorElement>('#main > .view .subbar__back, #main > .view .page__back, #main > .view .chat__back');
      if (back) start = { x: touch.clientX, y: touch.clientY, t: performance.now() };
    };
    const onMove = (event: TouchEvent) => {
      const node = view.current;
      if (!start || !node) return;
      const touch = event.touches[0];
      const x = touch.clientX - start.x;
      const y = touch.clientY - start.y;
      if (!active) {
        if (Math.abs(y) > 10 && Math.abs(y) > x) return reset();
        if (x < 8) return;
        active = true;
        node.getAnimations().forEach((a) => a.cancel());
        node.classList.add('is-swiping');
      }
      // The page moves across only: no scroll of it under the finger while it is being taken back.
      if (event.cancelable) event.preventDefault();
      dx = Math.max(0, x);
      node.style.transform = `translateX(${dx}px)`;
    };
    const onEnd = () => {
      const node = view.current;
      const link = back;
      if (!start || !active || !node || !link) return reset();
      const width = window.innerWidth;
      const speed = dx / Math.max(1, performance.now() - start.t);
      const done = dx > width / 3 || (dx > 40 && speed > 0.5);
      reset();
      if (!done) {
        const from = node.style.transform;
        node.style.transform = '';
        node.classList.remove('is-swiping');
        node.animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        return;
      }
      const from = node.style.transform;
      node.style.transform = `translateX(${width}px)`;
      const out = node.animate([{ transform: from }, { transform: `translateX(${width}px)` }], { duration: 220, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' });
      out.onfinish = () => {
        swipedBack = true;
        // The page stays out of sight until the one it goes back to takes its place (see `useViewTransition`).
        location.hash = link.getAttribute('href') ?? '#/';
        window.setTimeout(() => {
          if (!swipedBack) return;
          swipedBack = false;
          node.style.transform = '';
          node.classList.remove('is-swiping');
        }, 600);
      };
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [view]);
}

/**
 * A swipe across a week's strip of days turns the week, as the app's strip does: the days follow the finger, and
 * past a quarter of the way (or with a flick) the next week comes in from that side; a shorter one settles back.
 * The handlers go on the strip, the ref on the row of days that moves.
 */
export function useWeekSwipe(onWeek: (by: number) => void) {
  const drag = useRef<{ x: number; y: number; id: number; t: number; dx: number; on: boolean } | null>(null);
  const days = useRef<HTMLDivElement>(null);
  const swipedAt = useRef(0);
  const settle = () => {
    const node = days.current;
    if (!node) return;
    node.style.transition = 'transform 0.36s var(--ease-smooth), opacity 0.3s var(--ease)';
    node.style.transform = '';
    node.style.opacity = '';
  };
  const handlers = {
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId, t: performance.now(), dx: 0, on: false };
    },
    onPointerMove: (event: PointerEvent) => {
      const d = drag.current;
      if (!d || d.id !== event.pointerId) return;
      const dx = event.clientX - d.x;
      const dy = event.clientY - d.y;
      if (!d.on) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) d.on = true;
        else if (Math.abs(dy) > 10) drag.current = null;
        if (!d.on) return;
      }
      d.dx = dx;
      const node = days.current;
      if (node) {
        node.style.transition = 'none';
        node.style.transform = `translateX(${dx * 0.85}px)`;
        node.style.opacity = String(1 - Math.min(0.6, Math.abs(dx) / 500));
      }
    },
    onPointerUp: (event: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d || d.id !== event.pointerId || !d.on) return;
      swipedAt.current = performance.now();
      const width = days.current?.clientWidth ?? 360;
      const speed = Math.abs(d.dx) / Math.max(1, performance.now() - d.t);
      if (Math.abs(d.dx) > width / 4 || (Math.abs(d.dx) > 30 && speed > 0.4)) onWeek(d.dx < 0 ? 1 : -1);
      else settle();
    },
    onPointerCancel: () => {
      drag.current = null;
      settle();
    },
    onClickCapture: (event: MouseEvent) => {
      // The finger lifted over a day at the end of a swipe: that is not a tap on the day.
      if (performance.now() - swipedAt.current < 350) event.stopPropagation();
    },
  };
  return { handlers, days };
}
