import { useEffect, useRef, useState } from 'preact/hooks';
import { refreshAll } from '../lib/refresh';

/**
 * The phone's own gestures for the cabinet, as the app has them: pulling the page down at its top fetches it again,
 * a swipe to the right goes back from a page deeper in a section, and swipes across the schedule turn its days and
 * weeks. On a computer the trackpad's two-finger swipe does the same, instead of the browser's «back».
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

/** The gesture began on something that scrolls sideways itself (a row of chips, a strip): the swipe is its own. */
function insideSideways(target: EventTarget | null): boolean {
  for (let node = target instanceof Element ? target : null; node && node !== document.body; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflow = getComputedStyle(node).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
  }
  return false;
}

/** The page's view: what the pull lowers and the swipe back takes away. The tab bar and the photo stay. */
const pageView = () => document.querySelector<HTMLElement>('#main > .view');

/** The page's rubber band, as UIScrollView's: the further it is pulled, the harder it gives. */
function rubber(distance: number): number {
  const height = window.innerHeight || 800;
  return (1 - 1 / ((distance * 0.55) / height + 1)) * height;
}

/** How far the page has to come down before letting go fetches it again, and where it waits while it does. */
const PULL = 64;
const HOLD = 56;
const SETTLE = 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Pull to refresh, as in the app on the iPhone: at the top of the page a pull down brings the whole page down after
 * the finger, giving more the further it goes, and a ring fills in the space it opens. Let go past the mark, the page
 * stays a little lowered while the ring spins and the cabinet catches up, then rises back into place.
 */
export function PullToRefresh() {
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    let start: { x: number; y: number } | null = null;
    let armed = false;
    let pulled = 0;
    let node: HTMLElement | null = null;

    const place = (y: number, animate: boolean) => {
      if (!node) return;
      node.style.transition = animate ? SETTLE : 'none';
      node.style.transform = y ? `translateY(${y}px)` : '';
      setOffset(y);
    };
    const release = (target: HTMLElement | null) => {
      if (!target) return;
      // Back in place: nothing of the pull is left on the view for the page's own motion to trip over.
      window.setTimeout(() => {
        if (node === target && !armed && !busyRef.current) target.style.transition = '';
      }, 450);
    };

    const onStart = (event: TouchEvent) => {
      start = null;
      armed = false;
      pulled = 0;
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
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        // Down more than across: the pull. Up, or across: a scroll or a swipe, the page's own.
        if (dy <= 0 || Math.abs(dx) >= dy || window.scrollY > 0) {
          start = null;
          return;
        }
        armed = true;
        node = pageView();
      }
      // The page comes down after the finger, not the browser's own bounce.
      if (event.cancelable) event.preventDefault();
      pulled = rubber(Math.max(0, dy));
      place(pulled, false);
    };
    const onEnd = () => {
      if (!start) return;
      start = null;
      if (!armed) return;
      armed = false;
      const target = node;
      if (pulled < PULL) {
        place(0, true);
        release(target);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      place(HOLD, true);
      // The ring spins for a moment even when the answer is instant, so the pull visibly did something.
      void Promise.all([refreshAll(), new Promise((resolve) => window.setTimeout(resolve, 700))]).finally(() => {
        busyRef.current = false;
        setBusy(false);
        place(0, true);
        release(target);
      });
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
  }, []);

  const progress = busy ? 1 : Math.min(1, offset / PULL);
  // The ring stands in the middle of the space the page opens above itself.
  const y = Math.max(2, (offset - 36) / 2);
  const shown = busy || offset > 2;
  return (
    <div
      class={`ptr${shown ? ' is-on' : ''}${busy ? ' is-busy' : ''}${progress >= 1 ? ' is-ready' : ''}`}
      style={{ transform: `translate(-50%, ${y}px)`, opacity: busy ? 1 : Math.min(1, offset / 36) }}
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

/** Set while a swipe back is finishing: the page it goes back to appears in place, without the usual slide. */
export let swipedBack = false;
export function clearSwipedBack(): void {
  swipedBack = false;
}

/** The way back from the page on the screen, if it is deeper in its section. */
const backLink = () => document.querySelector<HTMLAnchorElement>('#main > .view .subbar__back, #main > .view .page__back, #main > .view .chat__back');

/**
 * A swipe to the right takes the page back, as a navigation stack does on iOS: the page follows the finger from
 * wherever the swipe starts and, let go past a fifth of the screen or with a flick, slides away while the page under
 * it appears; a shorter one brings it back. A trackpad's two-finger swipe does the same on a computer.
 */
export function useEdgeBack(view: { current: HTMLDivElement | null }): void {
  useEffect(() => {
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
    const follow = (node: HTMLElement, x: number) => {
      if (!node.classList.contains('is-swiping')) {
        node.getAnimations().forEach((a) => a.cancel());
        node.style.transition = 'none';
        node.classList.add('is-swiping');
      }
      node.style.transform = x ? `translateX(${x}px)` : '';
    };
    const putBack = (node: HTMLElement) => {
      const from = node.style.transform;
      node.style.transform = '';
      node.classList.remove('is-swiping');
      if (from) node.animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    };
    const goBack = (node: HTMLElement, link: HTMLAnchorElement) => {
      const width = window.innerWidth;
      const from = node.style.transform || 'none';
      const out = node.animate([{ transform: from }, { transform: `translateX(${width}px)` }], {
        duration: 220,
        easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
        fill: 'forwards',
      });
      // Whatever ends the slide (it finishing, or the page changing under it), the view is left in its place.
      const clean = () => {
        node.style.transform = '';
        node.classList.remove('is-swiping');
      };
      out.oncancel = clean;
      out.onfinish = () => {
        swipedBack = true;
        // The page stays out of sight until the one it goes back to takes its place (see `useViewTransition`).
        location.hash = link.getAttribute('href') ?? '#/';
        window.setTimeout(() => {
          if (!swipedBack) return;
          swipedBack = false;
          out.cancel();
          clean();
        }, 600);
      };
    };

    const onStart = (event: TouchEvent) => {
      reset();
      if (event.touches.length !== 1 || covered() || insideSideways(event.target)) return;
      if (!(event.target instanceof Element) || !event.target.closest('#main')) return;
      back = backLink();
      const touch = event.touches[0];
      if (back) start = { x: touch.clientX, y: touch.clientY, t: performance.now() };
    };
    const onMove = (event: TouchEvent) => {
      const node = view.current;
      if (!start || !node) return;
      const touch = event.touches[0];
      const x = touch.clientX - start.x;
      const y = touch.clientY - start.y;
      if (!active) {
        if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
        // Up, down or to the left: a scroll, not the way back.
        if (x <= 0 || Math.abs(y) * 1.2 > x) return reset();
        active = true;
      }
      // The page moves across only: no scroll of it under the finger while it is being taken back.
      if (event.cancelable) event.preventDefault();
      dx = Math.max(0, x);
      follow(node, dx);
    };
    const onEnd = () => {
      const node = view.current;
      const link = back;
      if (!start || !active || !node || !link) return reset();
      const speed = dx / Math.max(1, performance.now() - start.t);
      const done = dx > window.innerWidth / 5 || (dx > 30 && speed > 0.3);
      reset();
      if (done) goBack(node, link);
      else putBack(node);
    };

    // The trackpad: horizontal wheel steps while two fingers move, no touch to start or end it, so a pause ends it.
    let wheelX = 0;
    let wheelLink: HTMLAnchorElement | null = null;
    let wheelDone = false;
    let idle = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || event.ctrlKey) return;
      if (!(event.target instanceof Element) || !event.target.closest('#main') || covered() || insideSideways(event.target)) return;
      const node = view.current;
      const link = wheelLink ?? backLink();
      if (!node || !link) return;
      event.preventDefault();
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (!wheelDone && view.current) putBack(view.current);
        wheelX = 0;
        wheelLink = null;
        wheelDone = false;
      }, 160);
      if (wheelDone) return;
      wheelLink = link;
      wheelX = Math.max(0, wheelX - event.deltaX);
      follow(node, wheelX * 0.9);
      if (wheelX > 110) {
        wheelDone = true;
        goBack(node, link);
      }
    };

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (coarse) {
      window.addEventListener('touchstart', onStart, { passive: true });
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd, { passive: true });
      window.addEventListener('touchcancel', onEnd, { passive: true });
    }
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('wheel', onWheel);
      window.clearTimeout(idle);
    };
  }, [view]);
}

type Turn = {
  /** Where the gesture counts: the strip of days, or the whole page with the strip left out. */
  inside: (target: Element) => boolean;
  /** What follows the finger. */
  moving: () => HTMLElement | null;
  /** Turns by one: +1 to what comes after, −1 to what came before. */
  onTurn: (by: number) => void;
  /** The share of the width a swipe has to cover to turn. */
  share: number;
};

/**
 * A swipe across that turns what is shown by one, as the app's schedule does: the content follows the finger and,
 * past `share` of the width or with a flick, the next one comes in from that side; a shorter swipe settles back.
 * Touch on a phone, two fingers on a trackpad.
 */
function useTurn(turn: Turn) {
  const ref = useRef(turn);
  ref.current = turn;
  const swipedAt = useRef(0);

  useEffect(() => {
    const settle = () => {
      const node = ref.current.moving();
      if (!node) return;
      node.style.transition = 'transform 0.36s var(--ease-smooth), opacity 0.3s var(--ease)';
      node.style.transform = '';
      node.style.opacity = '';
    };
    const follow = (dx: number) => {
      const node = ref.current.moving();
      if (!node) return;
      node.style.transition = 'none';
      node.style.transform = `translateX(${dx * 0.85}px)`;
      node.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 600));
    };
    const finish = (by: number) => {
      swipedAt.current = performance.now();
      ref.current.onTurn(by);
    };

    let drag: { x: number; y: number; t: number; dx: number; on: boolean } | null = null;
    const onStart = (event: TouchEvent) => {
      drag = null;
      if (event.touches.length !== 1 || covered() || !(event.target instanceof Element) || !ref.current.inside(event.target)) return;
      if (insideSideways(event.target)) return;
      const touch = event.touches[0];
      drag = { x: touch.clientX, y: touch.clientY, t: performance.now(), dx: 0, on: false };
    };
    const onMove = (event: TouchEvent) => {
      const d = drag;
      if (!d) return;
      const touch = event.touches[0];
      const dx = touch.clientX - d.x;
      const dy = touch.clientY - d.y;
      if (!d.on) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) d.on = true;
        else if (Math.abs(dy) > 10) drag = null;
        if (!d.on) return;
      }
      if (event.cancelable) event.preventDefault();
      d.dx = dx;
      follow(dx);
    };
    const onEnd = () => {
      const d = drag;
      drag = null;
      if (!d?.on) return;
      const width = ref.current.moving()?.clientWidth || window.innerWidth;
      const speed = Math.abs(d.dx) / Math.max(1, performance.now() - d.t);
      if (Math.abs(d.dx) > width * ref.current.share || (Math.abs(d.dx) > 30 && speed > 0.4)) finish(d.dx < 0 ? 1 : -1);
      else settle();
    };

    let wheel = 0;
    let turned = false;
    let idle = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || event.ctrlKey) return;
      if (!(event.target instanceof Element) || covered() || !ref.current.inside(event.target) || insideSideways(event.target)) return;
      event.preventDefault();
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (!turned) settle();
        wheel = 0;
        turned = false;
      }, 160);
      // One swipe, one turn: the glide of the fingers after it is let to run out.
      if (turned) return;
      wheel -= event.deltaX;
      follow(wheel);
      if (Math.abs(wheel) > 90) {
        turned = true;
        finish(wheel < 0 ? 1 : -1);
      }
    };

    if (window.matchMedia('(pointer: coarse)').matches) {
      window.addEventListener('touchstart', onStart, { passive: true });
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd, { passive: true });
      window.addEventListener('touchcancel', onEnd, { passive: true });
    }
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('wheel', onWheel);
      window.clearTimeout(idle);
    };
  }, []);

  return swipedAt;
}

/**
 * A swipe across a week's strip of days turns the week, as the app's strip does. The ref goes on the strip, `days`
 * on the row of days that moves, and the handlers keep a swipe that ends over a day from choosing it.
 */
export function useWeekSwipe(onWeek: (by: number) => void) {
  const strip = useRef<HTMLDivElement>(null);
  const days = useRef<HTMLDivElement>(null);
  const swipedAt = useTurn({
    inside: (target) => !!strip.current?.contains(target),
    moving: () => days.current,
    onTurn: onWeek,
    share: 0.25,
  });
  const handlers = {
    onClickCapture: (event: MouseEvent) => {
      // The finger lifted over a day at the end of a swipe: that is not a tap on the day.
      if (performance.now() - swipedAt.current < 350) event.stopPropagation();
    },
  };
  return { strip, handlers, days };
}

/**
 * A swipe anywhere on the schedule's page below its strip of days turns the day: from the title down to the tab bar,
 * over the trainings and the empty space alike.
 */
export function useDaySwipe(moving: () => HTMLElement | null, onDay: (by: number) => void) {
  const swipedAt = useTurn({
    inside: (target) => !!target.closest('#main') && !target.closest('.week, .weekbar'),
    moving,
    onTurn: onDay,
    share: 1 / 3,
  });
  return {
    onClickCapture: (event: MouseEvent) => {
      if (performance.now() - swipedAt.current < 350) event.stopPropagation();
    },
  };
}
