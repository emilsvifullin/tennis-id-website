/**
 * A phone's keyboard, as an app handles it. iOS Safari does not shrink the page when the keyboard opens: it pans
 * the whole page up under it, and after the keyboard closes the page can stay panned, with an empty band at the
 * bottom until a swipe brings it back. Here the page's height follows what is actually visible (`--app-h`), a page
 * that fits on the screen is kept at the top, and a long page brings the active field into view. Sign-in has its
 * own scrolling layer, sized from the measured viewport and independent of its wallpaper.
 */

import { standalone } from './refresh';

const root = document.documentElement;
const fields = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, [contenteditable="true"]';
const NO_SOFT_KEYBOARD = 'tennis-no-soft-keyboard';
// The keyboard's height as measured on this device, for each width of the page (a phone upright, on its side, an
// iPad): the next time a field is taken, the page rises at once by exactly that much.
const KEYBOARD_KEY = 'tennis-keyboard';

function keptKeyboard(): number | null {
  try {
    const height = (JSON.parse(localStorage.getItem(KEYBOARD_KEY) ?? '{}') as Record<string, unknown>)[String(window.innerWidth)];
    return typeof height === 'number' && height > 140 && height < window.innerHeight - 100 ? height : null;
  } catch {
    return null;
  }
}

function keepKeyboard(height: number): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEYBOARD_KEY) ?? '{}') as Record<string, number>;
    if (Math.abs((all[String(window.innerWidth)] ?? 0) - height) <= 2) return;
    all[String(window.innerWidth)] = height;
    localStorage.setItem(KEYBOARD_KEY, JSON.stringify(all));
  } catch {
    /* private mode without storage: measured again next time */
  }
}
/**
 * How tall the page's content stands. Not the root's `scrollHeight`: that is never less than the layout viewport,
 * which in the installed app on an iPhone stays as tall as at launch while the keyboard is up, and a conversation
 * that fits above the keyboard would be taken for a long page and scrolled.
 */
const contentHeight = () => document.body.scrollHeight;

export function followViewport(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const iosHomeScreen = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let touching = false;
  window.addEventListener('touchstart', () => (touching = true), { passive: true });
  const lift = (event: TouchEvent) => {
    touching = event.touches.length > 0;
    if (!touching) sync();
  };
  window.addEventListener('touchend', lift, { passive: true });
  window.addEventListener('touchcancel', lift, { passive: true });
  // The keyboard has been up since the page was last put back: only then can the page have been panned and left.
  let panned = false;
  // The screen's full height, kept as the tallest the page has stood: a photo sized by it keeps its size and its
  // crop when the keyboard or the passwords' panel takes the bottom away, instead of shrinking and zooming.
  let full = 0;
  const measureFull = () => {
    const portrait = window.matchMedia('(orientation: portrait)').matches;
    const screenFull = standalone() ? (portrait ? screen.height : screen.width) : 0;
    full = Math.max(full, window.innerHeight, screenFull);
    root.style.setProperty('--screen-h', `${full}px`);
  };
  window.addEventListener('orientationchange', () => {
    full = 0;
    window.setTimeout(measureFull, 300);
  });
  measureFull();
  // Keep the cabinet's keyboard estimate for its inline editors. The sign-in layer uses measurements only,
  // since the system Password AutoFill sheet and the keyboard can take up different amounts of the screen.
  let guess = 0;
  let guessUntil = 0;
  let guessCheck = 0;
  // Sign-in takes only one guess: the keyboard going down. iOS reports that resize after the keyboard has gone, and
  // the card would set off late; the moment the field is let go is the moment it starts.
  let guessAuth = false;
  // A keyboard was guessed for a field just taken and has not been measured yet.
  let opening = false;
  // The guess is the keyboard going down: it holds until iOS reports the bottom given back. On an iPhone the keyboard
  // and Safari's bar after it took longer than the 700 ms of a guess, and in between the page read the keyboard's old
  // height again: a sheet over the page jumped back up by the keyboard's height for a fifth of a second (a real
  // iPhone, 8 Dec 2026, «Новый корт»).
  let guessDown = false;
  let blurredComposer: HTMLElement | null = null;
  // The last time a finger came off the page: a field taken within a moment of it was taken by the finger. Never,
  // until one does: 0 is the page's own first moment, and a field the page focuses as it opens is not tapped.
  let tappedAt = -Infinity;
  // The field the page itself focused, no finger on it (the club's code as its screen opens): iOS shows no keyboard.
  let pageFocused: HTMLElement | null = null;
  // Taking a field brought no keyboard up (a hardware keyboard, an iPhone shown on a Mac): no more guessing until one
  // is seen again, or the card rose for a keyboard that never came and dropped back a moment later.
  let noSoftKeyboard = (() => {
    try {
      return sessionStorage.getItem(NO_SOFT_KEYBOARD) === '1';
    } catch {
      return false;
    }
  })();
  // The note was just undone by something that came up right after a tap and has not been typed into yet: Safari's
  // passwords' sheet looks the same as a keyboard, and goes away taking the field with it, nothing typed.
  let doubt = false;
  const noteSoftKeyboard = (none: boolean) => {
    if (none === noSoftKeyboard) return;
    noSoftKeyboard = none;
    try {
      if (none) sessionStorage.setItem(NO_SOFT_KEYBOARD, '1');
      else sessionStorage.removeItem(NO_SOFT_KEYBOARD);
    } catch {
      /* private mode without storage: kept for this page only */
    }
  };
  const expect = (height: number, auth = false, down = false) => {
    guess = height;
    guessAuth = auth;
    guessDown = down;
    // Going down, the guess waits for iOS's own measure; two seconds at most, should none come.
    const lasts = down ? 2000 : 700;
    guessUntil = performance.now() + lasts;
    window.clearTimeout(guessCheck);
    guessCheck = window.setTimeout(sync, lasts + 20);
    // Sign-in moves in the same task: a frame's wait here is one the keyboard has already spent going down.
    if (auth) {
      cancelAnimationFrame(frame);
      frame = 0;
      apply();
    } else sync();
  };
  const moving = window.matchMedia('(width < 900px) and (prefers-reduced-motion: no-preference)');
  // A conversation rides the keyboard down at any width: an iPad on its side is wider than the phone's layout, and its
  // composer was left standing high for a frame and then dropped.
  const calm = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const uprightPhone = window.matchMedia('(orientation: portrait) and (width < 600px)');
  let frame = 0;
  const sync = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      apply();
    });
  };
  const apply = () => {
    measureFull();
    const auth = document.querySelector<HTMLElement>('.auth__viewport');
    const authZoomed = auth && vv.scale !== 1;
    // The keyboard's going down is guessed only over a measure that still has the keyboard up: once iOS shows the
    // bottom given back (Safari's bar may take some of it), the measure stands.
    const guessing =
      (!auth || guessAuth) && performance.now() < guessUntil && !(guessDown && window.innerHeight - vv.height <= 140);
    // A field held: against the screen's full height. The finger on a field already held, its keyboard put away with
    // its own key (an iPad's), has iOS scroll the page to the field and cut `innerHeight` down with the keyboard: against
    // that, no keyboard showed, the page was left scrolled 340 pt and the field hung in the middle of the screen, the
    // chat's head off the top (a real iPad upright, 7 Dec 2026).
    const fieldHeld = !!(document.activeElement as HTMLElement | null)?.matches(fields);
    // On iPadOS, the installed chat can keep the hardware keyboard's 32 pt suggestion bar in its viewport after
    // the composer loses focus. Its WebKit frame still reports the current window size via outerHeight.
    const closedAccessory = iosHomeScreen && blurredComposer?.isConnected && !fieldHeld && vv.scale === 1 &&
      vv.offsetTop === 0 && Math.abs(vv.height - window.innerHeight) < 1 &&
      window.innerWidth === window.outerWidth && window.outerHeight - window.innerHeight === 32;
    const measured = closedAccessory ? window.outerHeight : vv.height;
    const height = Math.round(authZoomed ? window.innerHeight : guessing ? guess : measured);
    const restingHeight = auth && standalone() ? full : fieldHeld ? Math.max(window.innerHeight, full) : window.innerHeight;
    const keyboard = !authZoomed && restingHeight - height > 140;
    // Sign-in: the card is laid out at once in its new place (above the keyboard, or back at the bottom) and is
    // carried there by a transform from where it stood, on the compositor, as the keyboard itself moves.
    const content =
      auth && !authZoomed && keyboard !== root.classList.contains('has-keyboard') && moving.matches
        ? auth.querySelector<HTMLElement>('.auth__content')
        : null;
    const from = content ? offsetIn(auth!, content) : 0;
    // A conversation as the keyboard goes down: where its messages and composer stand now, to carry them down from.
    const going = !auth && !keyboard && root.classList.contains('has-keyboard') && calm.matches ? riders() : null;
    root.style.setProperty('--app-h', `${height}px`);
    root.style.setProperty('--viewport-top', `${authZoomed ? 0 : vv.offsetTop}px`);
    if (keyboard && !auth && !guessing) keepKeyboard(restingHeight - height);
    if (!guessing && !authZoomed) {
      const held = !!(document.activeElement as HTMLElement | null)?.matches(fields);
      // Only a keyboard brought up by a finger on a field counts as one: the passwords' sheet that Safari opens by
      // itself after a reload takes the bottom away too, and would set the card guessing again on the next tap.
      if (keyboard) {
        if (held && performance.now() - tappedAt < 1500 && noSoftKeyboard) {
          noteSoftKeyboard(false);
          doubt = true;
        }
      }
      // A field taken with nothing coming up, or the bottom given back while a field is still held: a phone's own
      // keyboard stays as long as its field does, so what went was Safari's passwords' sheet, not a keyboard.
      else if (held && (opening || root.classList.contains('has-keyboard'))) {
        // Safari's passwords' sheet comes up for a single-line field only: a conversation's box that lost its keyboard
        // had it put away (an iPad's own key), and is still a field with a keyboard on this device.
        if (opening || !(document.activeElement instanceof HTMLTextAreaElement)) {
          noteSoftKeyboard(true);
          doubt = false;
        }
      }
      opening = false;
    }
    root.classList.toggle('has-keyboard', keyboard);
    // The auth form scrolls inside its own viewport. Scrolling the document while WebKit is panning for
    // Password AutoFill moves the wallpaper too, and can restart the viewport resize on every frame.
    if (auth) {
      if (content) slide(auth, content, from);
      else revealField(auth);
      return;
    }
    if (going) rideDown(going);
    if (keyboard) panned = true;
    const focused = document.activeElement as HTMLElement | null;
    const typing = !!focused?.matches(fields);
    if (contentHeight() <= height + 2) {
      // Panned away and left there by the keyboard. Anything else moving a page this short is its rubber band, the
      // finger pulling it or the page springing back after it: iOS brings it home smoothly, and putting it back
      // here at once would cut the spring short with a jerk.
      if (!touching && panned && (window.scrollY > 0 || vv.offsetTop > 0)) window.scrollTo(0, 0);
      if (!keyboard && !touching) panned = false;
    } else if (keyboard && typing) {
      // A sheet's field: the sheet already stands over the keyboard, only its own list is moved to the field.
      if (focused?.closest('.overlay')) focused.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      else focused?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };
  vv.addEventListener('resize', () => {
    // A keyboard guessed for sign-in gives way to the first real measure: with a hardware keyboard none comes up, and
    // the card goes back at once instead of after the guess runs out.
    if (guessAuth && guess < window.innerHeight) guessUntil = 0;
    // The keyboard measured: the measure stands at once. A kept height can be off (on an iPad on its side 80 pt short),
    // and holding it on for the rest of the guess left the field under the keyboard, iOS panning the page to it.
    if (!guessAuth && !guessDown && performance.now() < guessUntil && window.innerHeight - vv.height > 140 && Math.abs(vv.height - guess) > 2) guessUntil = 0;
    // The keyboard gone, as measured: the guess of its going down has done its work.
    if (guessDown && window.innerHeight - vv.height <= 140) guessUntil = 0;
    sync();
  });
  vv.addEventListener('scroll', () => sync());
  if (iosHomeScreen) window.addEventListener('resize', sync);
  document.addEventListener('input', () => (doubt = false), true);
  // The keyboard closed with nothing in its place: the page comes back to where it belongs.
  document.addEventListener('focusout', (event) => {
    if (event.target instanceof HTMLElement && event.target.matches('.chat .composer textarea')) {
      blurredComposer = event.target;
    }
    // Gone with nothing typed and no other field taking over: that was the passwords' sheet, the note stands again.
    if (doubt && !(event.relatedTarget instanceof HTMLElement && event.relatedTarget.matches(fields))) {
      doubt = false;
      noteSoftKeyboard(true);
    }
    // Sign-in: the field let go with no other field taking it, so the keyboard is going down. Known at once from
    // where the focus goes; waiting for the next task already loses frames of the keyboard's own motion.
    const to = event.relatedTarget;
    if (
      root.classList.contains('has-keyboard') &&
      (event.target as Element | null)?.closest?.('.auth__viewport') &&
      !(to instanceof HTMLElement && to.matches(fields))
    ) {
      expect(standalone() ? full : window.innerHeight, true, true);
      return;
    }
    window.setTimeout(() => {
      // Nothing to type in any more: the keyboard is on its way down.
      const next = document.activeElement as HTMLElement | null;
      const auth = !!document.querySelector('.auth__viewport');
      if (root.classList.contains('has-keyboard') && !next?.matches(fields)) {
        expect(auth && standalone() ? full : window.innerHeight, auth, true);
      } else sync();
    }, 0);
  });
  // A field taken on a phone, the keyboard not up yet: it comes up as tall as it was measured here before. The first
  // time, an upright phone's keyboard with its bar of suggestions is about 44% of the screen; an iPad's or a phone's on
  // its side is another share, and a wrong guess made the conversation jump up past the keyboard and drop back onto
  // it: there the page waits for the keyboard's own measure, and moves once.
  // Only a field the finger took: the passwords' panel that iOS brings up by itself is not a keyboard.
  document.addEventListener('focusin', (event) => {
    const field = event.target;
    if (!(field instanceof HTMLElement) || !field.matches(fields)) return;
    blurredComposer = null;
    pageFocused = performance.now() - tappedAt > 600 ? field : null;
    if (root.classList.contains('has-keyboard') || performance.now() - tappedAt > 600 || noSoftKeyboard) return;
    // Sign-in: iOS reports the keyboard only once it is up, and the card would wait there under it. The card stands
    // from the top whatever the keyboard's height, so it sets off with the keyboard, on a rough height.
    if (field.closest('.auth__viewport')) {
      opening = true;
      expect(Math.round(window.innerHeight * 0.56), true);
      return;
    }
    const kept = keptKeyboard();
    const height = kept
      ? window.innerHeight - kept
      : uprightPhone.matches
        ? Math.round(window.innerHeight * 0.56)
        : 0;
    if (!height) return;
    opening = true;
    expect(height);
  });
  // On a page that fits the screen (signing in, a conversation) the form itself rises over the keyboard: iOS is not
  // left to shove the whole page up, photo and all, and then have it put back. The field is focused by the tap
  // without that scroll.
  let tapAt: { x: number; y: number } | null = null;
  window.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      tapAt = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { passive: true },
  );
  window.addEventListener(
    'touchend',
    (event) => {
      tappedAt = performance.now();
      const field = event.target instanceof Element ? event.target.closest<HTMLElement>(fields) : null;
      const touch = event.changedTouches[0];
      const still =
        !!tapAt && !!touch && Math.abs(touch.clientX - tapAt.x) < 10 && Math.abs(touch.clientY - tapAt.y) < 10;
      // A field the page itself focused (the club's code, as its screen opens) holds the focus with no keyboard: iOS
      // brings the keyboard up only for a finger. The finger on it would bring it up with no focus event, iOS
      // scrolling the whole page to the field and shrinking `innerHeight` with the keyboard, so nothing here would see
      // a keyboard and the card would stay under it. It is taken again here instead, as any other tapped field is.
      const heldWithoutKeyboard =
        !!field && field === document.activeElement && field === pageFocused && !root.classList.contains('has-keyboard');
      if (
        !field ||
        !still ||
        !event.cancelable ||
        (field === document.activeElement && !heldWithoutKeyboard) ||
        contentHeight() > window.innerHeight + 2
      )
        return;
      if ((field as HTMLInputElement).disabled || (field as HTMLInputElement).readOnly) return;
      // From one field to another with the keyboard up (the address, then the password): the page already stands
      // above the keyboard, and iOS moves the focus itself. Taken here instead, the keyboard went down on an iPhone and
      // an iPad and stayed down, the password field held with nothing to type on (seen in Safari on both).
      if (root.classList.contains('has-keyboard') && (document.activeElement as HTMLElement | null)?.matches(fields)) return;
      event.preventDefault();
      if (heldWithoutKeyboard) {
        pageFocused = null;
        field.blur();
      }
      field.focus({ preventScroll: true });
    },
    { passive: false },
  );
  sync();
  if (standalone()) settleLaunch(sync);
}

/**
 * A conversation's list and composer, with where each stands now: the list by its last message, which stays where it
 * is on the screen as the list grows when the list was showing the end (the conversation keeps its end in view).
 */
type Rider = { element: HTMLElement; mark: () => number; atEnd: boolean; from: number };
function riders(): Rider[] | null {
  const chat = document.querySelector<HTMLElement>('.chat');
  const list = chat?.querySelector<HTMLElement>(':scope > .chat__list');
  const foot = chat?.querySelector<HTMLElement>(':scope > .chat__foot');
  if (!list || !foot) return null;
  const last = () => (list.lastElementChild as HTMLElement | null) ?? list;
  const rider = (element: HTMLElement, mark: () => number, atEnd: boolean): Rider => ({ element, mark, atEnd, from: mark() });
  return [
    rider(list, () => last().getBoundingClientRect().bottom, list.scrollHeight - list.scrollTop - list.clientHeight < 2),
    rider(foot, () => foot.getBoundingClientRect().top, false),
  ];
}

/**
 * The keyboard going down: the conversation is laid out at once at the bottom of the screen, its messages and composer
 * set back to where they were seen and let go, so they go down with the keyboard on the keyboard's own curve, as they
 * stand on it while it is up. Transform only, on the compositor; the photo behind and the title stay where they are.
 */
function rideDown(going: Rider[]): void {
  for (const rider of going) {
    rider.element.getAnimations().forEach((motion) => motion.id === 'chat-keyboard' && motion.cancel());
    // The list keeps its end in view as it grows (ChatView's observer does it before the next frame; done here
    // already, to know where the last message lands).
    if (rider.atEnd) rider.element.scrollTop = rider.element.scrollHeight;
    const delta = rider.from - rider.mark();
    if (Math.abs(delta) < 2) continue;
    rider.element.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
      id: 'chat-keyboard',
      duration: 500,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    });
  }
}

/** Where the element stands on the screen inside the scrolling layer, with any motion it is in the middle of. */
const offsetIn = (layer: HTMLElement, element: HTMLElement) =>
  element.getBoundingClientRect().top - layer.getBoundingClientRect().top;

/**
 * The sign-in card, already in its new place, set back to where it was seen and let go: transform only, so it moves
 * at the display's rate whatever the page is doing. A move that starts mid-way starts from where the card is. The
 * insertion caret is drawn by the system at the field's final place, so it is hidden while the card travels.
 */
function slide(layer: HTMLElement, element: HTMLElement, from: number): void {
  element.getAnimations().forEach((motion) => motion.id === 'auth-keyboard' && motion.cancel());
  // The layer has just been cut to the keyboard's top, which is still on its way up: while the card travels it may
  // stand past the layer's edge without being clipped there (the keyboard itself covers it).
  root.classList.add('is-auth-moving');
  const delta = from - offsetIn(layer, element);
  if (Math.abs(delta) < 2) {
    root.classList.remove('is-auth-moving');
    return;
  }
  const motion = element.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
    id: 'auth-keyboard',
    duration: 500,
    // The curve of the keyboard on iOS: quick out, long settle.
    easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
  });

  motion.finished.then(
    () => {
      root.classList.remove('is-auth-moving');
      revealField(layer);
    },
    () => undefined,
  );
}

/**
 * With the keyboard up, the field being typed in is brought into the sign-in layer's view: a card taller than the
 * space above the keyboard (a narrow phone, large text, the club's code under a two-line title) kept it under the
 * keyboard. Only the layer scrolls, never the page; while the card travels the layer does not scroll at all.
 */
function revealField(layer: HTMLElement): void {
  if (!root.classList.contains('has-keyboard') || root.classList.contains('is-auth-moving')) return;
  const field = document.activeElement as HTMLElement | null;
  if (!field?.matches(fields) || !layer.contains(field)) return;
  const edge = layer.getBoundingClientRect().top + layer.clientHeight - 16;
  const below = field.getBoundingClientRect().bottom - edge;
  if (below > 0) layer.scrollTop += below;
}

/**
 * Opened from the home screen, iOS can start the web app one status bar short: the page is laid out 62 points
 * shorter than the screen, so the tab bar floats above its place, until a page long enough to scroll (the settings)
 * makes WebKit measure again. While the page stands shorter than the screen, it is made two pixels taller for two
 * frames, which brings that measuring about at once; nothing on the screen moves, the page is not scrolled by it.
 * The moment WebKit sizes the app differs from launch to launch, so the first seconds are watched.
 */
function settleLaunch(sync: () => void): void {
  // A status bar short of the screen it stands on is the short start; a larger gap is something else (a split view).
  const short = () => {
    const full = window.matchMedia('(orientation: portrait)').matches ? screen.height : screen.width;
    const gap = full - window.innerHeight;
    return gap > 0 && gap <= 80;
  };
  let settling = false;
  const settle = () => {
    if (settling || !short()) return;
    settling = true;
    document.body.style.minHeight = 'calc(100vh + 2px)';
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.body.style.minHeight = '';
        settling = false;
        sync();
      }),
    );
  };
  let tries = 0;
  const watch = window.setInterval(() => {
    settle();
    if (++tries >= 20 || (tries > 3 && !short())) window.clearInterval(watch);
  }, 300);
  settle();
  // Coming back from the background can bring the short start again.
  window.visualViewport?.addEventListener('resize', settle);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') window.setTimeout(settle, 100);
  });
  window.addEventListener('pageshow', settle);
}
