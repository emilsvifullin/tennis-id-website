import { useEffect, useRef, useState } from 'preact/hooks';
import { refreshAll } from '../lib/refresh';
import { onLeave } from '../lib/router';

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
 * Pages left behind, as they last looked and where they were scrolled: what a swipe back shows under the page it
 * takes away, as iOS keeps the screen under the one pushed onto it. The router hands over each page as it is left.
 */
const behind = new Map<string, Behind>();
type Behind = {
  page: HTMLElement;
  scroll: number;
  /** The photo behind it and whether it was darkened: the page brings its own back with it, not the top one's. */
  wall: string;
  quiet: boolean;
  /** The tab bar, when the page had it and the page over it may not (a conversation): it goes with its page. */
  tab: { node: HTMLElement; rect: DOMRect } | null;
};
/** On the screen: a fixed bar has no offset parent, so it is told by its boxes. */
const shown = (node: HTMLElement | null): node is HTMLElement => !!node && node.getClientRects().length > 0;
/** The page last left: a page opened from it slides in over it. */
let left = '';

onLeave((from) => {
  const view = pageView();
  if (!view || !from) return;
  const page = view.cloneNode(true) as HTMLElement;
  page.removeAttribute('style');
  page.className = 'view view--behind';
  page.setAttribute('aria-hidden', 'true');
  page.inert = true;
  page.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  const walls = [...document.querySelectorAll<HTMLElement>('.walls > .wall:not(.is-out)')];
  const bar = document.querySelector<HTMLElement>('.tabbar');
  const tab = shown(bar) ? { node: bar.cloneNode(true) as HTMLElement, rect: bar.getBoundingClientRect() } : null;
  if (tab) {
    tab.node.setAttribute('aria-hidden', 'true');
    tab.node.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  }
  behind.delete(from);
  behind.set(from, {
    page,
    scroll: window.scrollY,
    wall: walls.length ? walls[walls.length - 1].style.backgroundImage : '',
    quiet: !!document.querySelector('.walls__shade.is-on'),
    tab,
  });
  left = from;
  if (behind.size > 12) behind.delete(behind.keys().next().value as string);
});

/** Where the page at this address was scrolled when it was left, if it was. */
export function scrollBehind(hash: string): number | null {
  return behind.get(hash)?.scroll ?? null;
}

/** The page coming back was put where it had been scrolled: a page that would start at its top leaves it there. */
let restored = '';
export function markRestored(hash: string): void {
  restored = hash;
}
export const cameBackTo = () => restored !== '' && restored === location.hash;

/** The swipe back under way, if any: the route changing under it ends it (see `useViewTransition`). */
let current: Pop | null = null;
export function endSwipeBack(): void {
  current?.end();
  current = null;
}

type Pop = {
  /** The page has been moved this far to the right. */
  readonly x: number;
  readonly leaving: boolean;
  move(x: number): void;
  /** Let go, moving at this speed (px per ms, to the right is positive): the page leaves or comes back. */
  release(velocity: number): void;
  /** Takes the page away to the right whatever the finger did: the back button runs the same motion as the swipe. */
  go(velocity?: number): void;
  /** Brings the page into place: a page pushed on comes in so. */
  settle(velocity: number): void;
  end(): void;
};

/** How far past the screen's edge the page taken back goes: its shadow's width. */
const OUT = 56;

/** A critically damped spring, as UIKit finishes a gesture: it starts at the finger's speed and settles with no bounce. */
function spring(
  from: number,
  to: number,
  velocity: number,
  paint: (x: number) => void,
  done: () => void,
  /** Ends it early, once the motion has done what it is for (the page is off the screen): no slow last points. */
  enough: (x: number) => boolean = () => false,
  /** How quickly it settles: UIKit's finish of a gesture by default, a little calmer for a page pushed on. */
  w = 18,
): () => void {
  if (reducedMotion()) {
    paint(to);
    done();
    return () => undefined;
  }
  const x0 = from - to;
  const v0 = velocity * 1000;
  const t0 = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    const t = (now - t0) / 1000;
    const e = Math.exp(-w * t);
    const off = (x0 + (v0 + w * x0) * t) * e;
    const speed = (v0 - w * (v0 + w * x0) * t) * e;
    if ((Math.abs(off) < 0.5 && Math.abs(speed) < 30) || t > 1.2) {
      paint(to);
      done();
      return;
    }
    paint(to + off);
    if (enough(to + off)) {
      done();
      return;
    }
    frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A swipe back has just ended: the photo of the page come back stands at once, as the swipe already showed it. */
let settling = false;
export const wallsSettling = () => settling;

/** Whether the page on the screen has its photo darker (a page deeper in its section): told by `useWall`. */
let topQuiet = false;
export function noteQuiet(quiet: boolean): void {
  topQuiet = quiet;
}

/**
 * Takes the page on the screen back by hand. The page follows the finger and the one it
 * goes back to shows under it, a third of the way out to the left, coming into place as the top one goes.
 */
function startPop(node: HTMLElement, target: string): Pop {
  node.getAnimations().forEach((a) => a.cancel());
  const width = node.offsetWidth || window.innerWidth;
  const saved = behind.get(target);
  const box = node.getBoundingClientRect();
  let frame: HTMLDivElement | null = null;
  let page: HTMLElement | null = null;
  let tab: HTMLElement | null = null;
  let lift = 0;
  if (saved) {
    // A window over the page beneath, from the left edge to the edge of the page being taken: the top page's own
    // see-through glass shows the photo, not the page under it.
    frame = document.createElement('div');
    frame.className = 'view-under';
    // Fixed to the screen: the page opened may scroll to its top under it, the one beneath stays as it was left.
    frame.style.cssText = `top:${box.top}px;left:${box.left}px;width:0;height:${Math.max(0, window.innerHeight - box.top)}px`;
    page = saved.page;
    page.style.width = `${width}px`;
    // The page beneath stands where it was scrolled when it was left, and it is scrolled there again on arriving.
    lift = window.scrollY - saved.scroll;
    frame.append(page);
    // A conversation has no tab bar, the list under it has: the bar is the list's, it comes and goes with it.
    const bar = document.querySelector<HTMLElement>('.tabbar');
    if (saved.tab && !shown(bar)) {
      tab = saved.tab.node;
      const r = saved.tab.rect;
      Object.assign(tab.style, {
        position: 'absolute', left: `${r.left - box.left}px`, top: `${r.top - box.top}px`,
        bottom: 'auto', width: `${r.width}px`, transform: 'none', margin: '0',
      });
      frame.append(tab);
    }
    node.before(frame);
  }
  node.style.transition = 'none';
  node.classList.add('is-swiping');
  // Each page has its photo as it had it, lighter or darker: under the page being taken, the top page's; in the
  // window beside it, the photo of the page beneath. Nothing lightens or darkens as the finger moves.
  // The photos already on the screen do this, held where they are and cut at the page's edge: WebKit can paint a
  // layer made at this moment a frame before its image, and a copy of the photo made for a push showed only its
  // dark gradient for that frame, the whole screen blinking darker. A copy is made only when the photo of the page
  // beneath is no longer on the screen (back from a conversation), and a swipe back starts with it out of sight.
  const walls = document.querySelector<HTMLElement>('.walls');
  const shade = walls?.querySelector<HTMLElement>(':scope > .walls__shade') ?? null;
  const quietBelow = !!saved?.quiet;
  const quietTop = topQuiet;
  const held = new Set<HTMLElement>();
  const hold = (layer: HTMLElement) => {
    if (held.has(layer)) return;
    held.add(layer);
    Object.assign(layer.style, { transition: 'none', animation: 'none', opacity: '1' });
  };
  let beneath: HTMLElement | null = null;
  let under: HTMLDivElement | null = null;
  let wallsLeft = 0;
  let wallsWidth = 0;
  if (saved && walls) {
    const w = walls.getBoundingClientRect();
    wallsLeft = box.left - w.left;
    wallsWidth = w.width;
    if (saved.wall) {
      beneath = [...walls.querySelectorAll<HTMLElement>(':scope > .wall')].filter((l) => l.style.backgroundImage === saved.wall).pop() ?? null;
      if (beneath) hold(beneath);
      else {
        under = document.createElement('div');
        under.className = 'walls-under';
        // Under the copy the live photo stays visible, in case the copy is painted a frame late.
        under.style.backgroundColor = 'transparent';
        const photo = document.createElement('div');
        photo.className = 'wall is-still';
        photo.style.backgroundImage = saved.wall;
        under.append(photo);
        const dark = document.createElement('div');
        dark.className = `walls__shade${quietBelow ? ' is-on' : ''}`;
        under.append(dark);
        under.style.clipPath = `inset(0 ${wallsWidth - wallsLeft}px 0 ${wallsLeft}px)`;
        walls.append(under);
      }
    }
    if (shade) shade.style.transition = 'none';
  }
  /** The photo of the page on top: the newest one not on its way out (the page may set it a moment after). */
  const topLayer = () => [...(walls?.querySelectorAll<HTMLElement>(':scope > .wall:not(.is-out)') ?? [])].pop() ?? null;
  const paintWalls = (reach: number) => {
    if (!saved || !walls) return;
    const edge = wallsLeft + reach;
    const right = `inset(0 0 0 ${edge}px)`;
    const left = `inset(0 ${Math.max(0, wallsWidth - edge)}px 0 0)`;
    const top = topLayer();
    if (top && top !== beneath) {
      hold(top);
      top.style.clipPath = right;
    }
    // The page on top has no photo (a conversation): the one beneath shows only beside it.
    if (beneath) beneath.style.clipPath = top ? '' : left;
    if (under) under.style.clipPath = `inset(0 ${Math.max(0, wallsWidth - edge)}px 0 ${wallsLeft}px)`;
    if (shade) {
      shade.style.opacity = quietBelow || quietTop ? '1' : '0';
      shade.style.clipPath = quietBelow === quietTop ? '' : quietTop ? right : under ? 'inset(0 0 0 100%)' : left;
    }
  };
  /** The photos let go: as the page now shown has them, at once, with nothing fading on the way. */
  const releaseWalls = () => {
    for (const layer of held) {
      layer.style.clipPath = '';
      // A photo already on its way out stays out of sight, not faded out again over the page.
      if (layer.classList.contains('is-out')) layer.style.opacity = '0';
      // Its fade in stays off: given back, it would start again from nothing and the photo would blink out.
      else Object.assign(layer.style, { transition: '', opacity: '' });
    }
    if (shade) Object.assign(shade.style, { transition: '', opacity: '', clipPath: '' });
  };

  let x = 0;
  let leaving = false;
  let stop: () => void = () => undefined;
  let alive = true;
  const paint = (to: number) => {
    if (!alive) return;
    // Past the edge by its shadow's width, so the shadow does not linger at the edge before the page is gone.
    x = Math.max(0, Math.min(width + OUT, to));
    node.style.transform = x ? `translateX(${x}px)` : '';
    const reach = Math.min(x, width);
    if (frame && page) {
      const left = 1 - reach / width;
      frame.style.width = `${reach}px`;
      page.style.transform = `translate(${-0.3 * width * left}px, ${lift}px)`;
      if (tab) tab.style.transform = `translateX(${-0.3 * width * left}px)`;
    }
    paintWalls(reach);
  };
  const clean = () => {
    alive = false;
    stop();
    frame?.remove();
    if (leaving) {
      // Gone back, the page come back sets its photo a moment later, at once (`wallsSettling`): until then the
      // photos stand as the page beneath had them, whole.
      if (beneath) beneath.style.clipPath = '';
      for (const layer of held) if (layer !== beneath) layer.style.opacity = '0';
      if (shade) Object.assign(shade.style, { opacity: quietBelow ? '1' : '0', clipPath: '' });
      const copy = under;
      window.setTimeout(() => {
        copy?.remove();
        releaseWalls();
        settling = false;
        walls?.classList.remove('is-settling');
      }, 150);
    } else {
      under?.remove();
      releaseWalls();
    }
    node.style.transform = '';
    node.style.transition = '';
    node.classList.remove('is-swiping');
    if (current === pop) current = null;
  };
  const pop: Pop = {
    get x() {
      return x;
    },
    get leaving() {
      return leaving;
    },
    move(to) {
      if (leaving) return;
      stop();
      paint(to);
    },
    release(velocity) {
      if (!alive || leaving) return;
      // Where the page would come to rest at this speed: past half the width, or flicked, it goes, as iOS's own way
      // back does. Past a quarter was too soon: a page drawn a third of the way to look under it and let go went.
      const go = velocity > -0.1 && ((velocity > 0.3 && x > 16) || x + velocity * 180 > width / 2);
      if (!go) {
        stop = spring(x, 0, velocity, paint, clean);
        return;
      }
      pop.go(Math.max(velocity, 0.6));
    },
    go(velocity = 0) {
      if (!alive || leaving) return;
      leaving = true;
      // Aimed past the edge and done the moment the page and its shadow are off it: the page leaves at speed, it
      // does not slow to a stop at the edge and then vanish.
      const goBack = () => {
        swipedBack = true;
        settling = true;
        walls?.classList.add('is-settling');
        // The page stays out of sight until the one it goes back to takes its place (see `useViewTransition`).
        location.hash = target;
        window.setTimeout(() => {
          if (!swipedBack || !alive) return;
          swipedBack = false;
          clean();
        }, 600);
      };
      stop = spring(x, width + OUT + 40, velocity, paint, goBack, (at) => at >= width + OUT);
    },
    settle(velocity) {
      if (!alive || leaving) return;
      stop();
      stop = spring(x, 0, velocity, paint, clean, undefined, 16);
    },
    end: clean,
  };
  paint(0);
  return pop;
}

/**
 * A page opened deeper in its section comes in from the right over the one it was opened from, as a navigation
 * stack pushes it on iOS: that page slides a third of the way out to the left. Caught by the
 * finger on its way in, it can be taken straight back.
 */
export function pushIn(node: HTMLElement): boolean {
  if (!left || !behind.has(left) || reducedMotion() || window.matchMedia('(min-width: 900px)').matches) return false;
  endSwipeBack();
  const pop = startPop(node, left);
  current = pop;
  pop.move((node.offsetWidth || window.innerWidth) + OUT);
  pop.settle(-1.2);
  return true;
}

/**
 * Whether the page now on the screen was opened over the one just left: its way back leads there. A player opened
 * from the list of all players is no deeper in the address than the list, and it is still pushed onto it.
 */
export function opensOverLeft(): boolean {
  const link = backLink();
  return !!left && !!link && link.getAttribute('href') === left;
}

/** Whether the page this link goes back to was kept, so that it can be shown under the page taken away. */
const kept = (link: HTMLAnchorElement) => behind.has(link.getAttribute('href') ?? '');

/** The finger's speed over its last moments, in px per ms. */
function tracker() {
  let points: { x: number; t: number }[] = [];
  return {
    add(x: number) {
      const t = performance.now();
      points.push({ x, t });
      points = points.filter((p) => t - p.t < 90);
    },
    speed() {
      if (points.length < 2) return 0;
      const a = points[0];
      const b = points[points.length - 1];
      return (b.x - a.x) / Math.max(8, b.t - a.t);
    },
    clear() {
      points = [];
    },
  };
}

/**
 * A swipe to the right takes the page back, as a navigation stack does on iOS: the page follows the finger from
 * wherever the swipe starts, the page it goes back to shows from under it, and let go it springs on at the finger's
 * speed, away or back into place. A page springing back can be caught again. A trackpad's two-finger swipe does the
 * same on a computer.
 */
export function useEdgeBack(view: { current: HTMLDivElement | null }): void {
  useEffect(() => {
    let start: { x: number; y: number; base: number } | null = null;
    let back: HTMLAnchorElement | null = null;
    let active = false;
    const speed = tracker();

    const reset = () => {
      start = null;
      back = null;
      active = false;
      speed.clear();
    };
    const onStart = (event: TouchEvent) => {
      reset();
      if (event.touches.length !== 1 || covered() || insideSideways(event.target)) return;
      if (!(event.target instanceof Element) || !event.target.closest('#main')) return;
      if (current?.leaving) return;
      back = backLink();
      const touch = event.touches[0];
      // A page still springing back into place is caught where it is.
      if (back) start = { x: touch.clientX, y: touch.clientY, base: current?.x ?? 0 };
    };
    const onMove = (event: TouchEvent) => {
      const node = view.current;
      if (!start || !node || !back) return;
      const touch = event.touches[0];
      const x = touch.clientX - start.x;
      const y = touch.clientY - start.y;
      if (!active) {
        if (start.base === 0) {
          if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
          // Up, down or to the left: a scroll, not the way back.
          if (x <= 0 || Math.abs(y) * 1.2 > x) return reset();
        }
        active = true;
        if (!current) current = startPop(node, back.getAttribute('href') ?? '#/');
        // From where the finger is now: the page does not jump by the few points it took to tell the direction.
        start.x = touch.clientX;
        start.base = current.x;
      }
      // The page moves across only: no scroll of it under the finger while it is being taken back.
      if (event.cancelable) event.preventDefault();
      speed.add(touch.clientX);
      current?.move(start.base + touch.clientX - start.x);
    };
    const onEnd = () => {
      if (active) current?.release(speed.speed());
      reset();
    };

    // The trackpad: horizontal wheel steps while two fingers move, no touch to start or end it, so a pause ends it.
    let wheelX = 0;
    let wheelDone = false;
    let idle = 0;
    const wheelSpeed = tracker();
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || event.ctrlKey) return;
      if (!(event.target instanceof Element) || !event.target.closest('#main') || covered() || insideSideways(event.target)) return;
      const node = view.current;
      const link = backLink();
      if (!node || (!link && !wheelDone)) return;
      event.preventDefault();
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (!wheelDone) current?.release(0);
        wheelX = 0;
        wheelDone = false;
        wheelSpeed.clear();
      }, 160);
      if (wheelDone || !link) return;
      if (!current) {
        if (event.deltaX >= 0) return;
        current = startPop(node, link.getAttribute('href') ?? '#/');
        wheelX = 0;
      }
      wheelX = Math.max(0, wheelX - event.deltaX);
      wheelSpeed.add(wheelX * 0.9);
      current.move(wheelX * 0.9);
      if (wheelX > 110) {
        wheelDone = true;
        current.release(Math.max(0.8, wheelSpeed.speed()));
      }
    };

    // The back button takes the page away just as a swipe does, the page it goes back to appearing from under it.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a') : null;
      const node = view.current;
      if (!link || !node || link !== backLink() || current || !kept(link)) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.preventDefault();
      current = startPop(node, link.getAttribute('href') ?? '#/');
      current.go();
    };

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (coarse) {
      window.addEventListener('touchstart', onStart, { passive: true });
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd, { passive: true });
      window.addEventListener('touchcancel', onEnd, { passive: true });
    }
    window.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('wheel', onWheel);
      window.clearTimeout(idle);
      endSwipeBack();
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
  // No swipe yet: never «just now». The page's clock starts at zero, so a 0 here took the first taps for a swipe's end.
  const swipedAt = useRef(Number.NEGATIVE_INFINITY);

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
    // The glide after a turn: macOS keeps sending ever smaller steps for a second or more after the fingers lift.
    let lastStep = 0;
    let lastSign = 0;
    let fading = false;
    let turnedAt = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || event.ctrlKey) return;
      if (!(event.target instanceof Element) || covered() || !ref.current.inside(event.target) || insideSideways(event.target)) return;
      event.preventDefault();
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (!turned) settle();
        wheel = 0;
        turned = false;
        lastStep = 0;
        fading = false;
      }, 160);
      const step = Math.abs(event.deltaX);
      const sign = Math.sign(event.deltaX);
      if (turned) {
        // One swipe, one turn: the glide is let to run out. A step the other way, or steps growing again once the
        // glide has begun to fade, are the fingers on the trackpad again — a new swipe, not the tail of the last.
        const again = (sign !== 0 && sign !== lastSign) || (fading && step > lastStep * 1.6 + 2 && performance.now() - turnedAt > 120);
        if (step < lastStep) fading = true;
        lastStep = step;
        if (!again) return;
        turned = false;
        fading = false;
        wheel = 0;
      }
      lastStep = step;
      if (sign) lastSign = sign;
      wheel -= event.deltaX;
      follow(wheel);
      if (Math.abs(wheel) > 80) {
        turned = true;
        turnedAt = performance.now();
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
