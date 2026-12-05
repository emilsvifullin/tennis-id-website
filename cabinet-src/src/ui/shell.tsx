import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useWide } from '../lib/hooks';
import { signOut } from '../lib/auth';
import { href, navigate, route } from '../lib/router';
import { clearSwipedBack, endSwipeBack, markRestored, noteQuiet, opensOverLeft, PullToRefresh, pushIn, scrollBehind, swipedBack, useEdgeBack, wallsSettling } from './gestures';
import { Icon, type IconName } from './icons';
import { Avatar } from './kit';
import { confirmBox, openPopover } from './overlays';

export interface Tab {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
  /** What the badge counts, for screen readers: «непрочитанных» unless said otherwise. */
  badgeLabel?: string;
}

/** The cabinet's frame: the app's floating tab bar on a phone, a sidebar on a wide screen. */
export function AppShell({
  tabs,
  active,
  children,
  me,
  role,
  chat,
  onSearch,
}: {
  tabs: Tab[];
  active: string;
  children: ComponentChildren;
  me?: { name: string; avatar: string | null; email?: string };
  role?: string;
  /** A conversation fills the screen down to the tab bar, its composer over it. */
  chat?: boolean;
  /** The sidebar's search, with its shortcut beside it. */
  onSearch?: () => void;
}) {
  const index = Math.max(0, tabs.findIndex((t) => t.id === active));
  const settingsId = tabs[tabs.length - 1].id;
  const sideTabs = me ? tabs.slice(0, -1) : tabs;
  const onSettings = !!me && active === settingsId;
  const view = useRef<HTMLDivElement>(null);
  useViewTransition(view);
  useEdgeBack(view);
  const tap = useTabTap();
  // A conversation's photo is ready before one is opened: it slides in whole, not black and then the photo.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const photo = new Image();
      photo.src = wallUrl('chats');
      photo.decode?.().catch(() => undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div class={`shell${chat ? ' shell--chat' : ''}`}>
      <aside class="sidebar" aria-label="Разделы">
        {/* The wordmark leads back to the club's site, as a logo does; a small «сайт ↗» says so on hover. */}
        <a class="sidebar__brand" href={SITE} aria-label="Tennis ID — на сайт">
          <span>
            TENNIS&nbsp;ID<i>.</i>
          </span>
          <small aria-hidden="true">
            сайт
            <Icon name="external" />
          </small>
        </a>
        {onSearch && (
          <button type="button" class="sidebar__search" onClick={onSearch} aria-keyshortcuts="Meta+K Control+K">
            <Icon name="search" />
            <span>Поиск</span>
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
        )}
        {/* With a profile button below, settings live in its menu: the list keeps only the sections. */}
        <nav style={{ '--i': index } as Record<string, number>}>
          {/* On the settings page no section of the list is chosen: no plate at all, not one left on an empty row. */}
          {!onSettings && <span class="sidebar__indicator" aria-hidden="true" />}
          {sideTabs.map((tab) => (
            <a key={tab.id} href={href(tab.id)} aria-current={tab.id === active ? 'page' : undefined}>
              <Icon name={tab.icon} />
              <span>{tab.label}</span>
              {!!tab.badge && <span class="badge">{tab.badge > 99 ? '99+' : tab.badge}</span>}
            </a>
          ))}
        </nav>
        {me && (
          <div class="sidebar__foot">
            <button
              type="button"
              class="sidebar__me"
              aria-haspopup="dialog"
              aria-label={`${me.name}, меню профиля`}
              onClick={(e) => openPopover(e.currentTarget, (close) => <MeMenu settings={settingsId} close={close} />, 'start', 'Профиль')}
            >
              <Avatar name={me.name} path={me.avatar} size={36} />
              <span class="sidebar__who">
                <b>{me.name}</b>
                <small>{role ?? me.email ?? 'Игрок'}</small>
              </span>
              <Icon name="updown" class="sidebar__me-icon" />
            </button>
          </div>
        )}
      </aside>
      <main class="shell__main" id="main">
        <WallLayer />
        <TitleBar />
        <div ref={view} class="view">
          {children}
        </div>
      </main>
      <nav class="tabbar" aria-label="Разделы" style={{ '--i': index, '--n': tabs.length } as Record<string, number>}>
        <span class="tabbar__indicator" aria-hidden="true" />
        {tabs.map((tab) => (
          <a key={tab.id} href={href(tab.id)} aria-current={tab.id === active ? 'page' : undefined} onTouchStart={tap.start} onTouchEnd={(e) => tap.end(e, tab.id)}>
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
            {!!tab.badge && (
              <span class="badge" aria-label={`${tab.badgeLabel ?? 'непрочитанных'}: ${tab.badge}`}>
                {tab.badge > 99 ? '99+' : tab.badge}
              </span>
            )}
          </a>
        ))}
      </nav>
      <PullToRefresh />
    </div>
  );
}

/**
 * A tab opens on the touch itself. iOS keeps the click from a tap that only stopped the page's coasting after a
 * swipe, and the tab then took a second tap; the bar answers the finger lifting instead, as the app's does.
 */
function useTabTap() {
  const touch = useRef<{ x: number; y: number } | null>(null);
  return {
    start: (event: TouchEvent) => {
      const t = event.touches[0];
      touch.current = event.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
    },
    end: (event: TouchEvent, id: string) => {
      const from = touch.current;
      touch.current = null;
      const t = event.changedTouches[0];
      if (!from || !t || Math.hypot(t.clientX - from.x, t.clientY - from.y) > 12) return;
      // The click that may still follow would only repeat it.
      if (event.cancelable) event.preventDefault();
      navigate(id);
    },
  };
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * How the page under the bar changes, as a navigation stack does: a deeper page slides in from the right, going back
 * brings the page in from the left, another tab rises into place. Only the new page moves; the bar, the sidebar and
 * the photo behind stay still. A conversation switched beside the chat list is left to the chat itself.
 */
function useViewTransition(view: { current: HTMLDivElement | null }): void {
  const path = route.value.parts;
  const key = path.join('/');
  const section = path[0] ?? '';
  const depth = path.length;
  const last = useRef({ key, section, depth });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { key, section, depth };
    const node = view.current;
    // Whatever a gesture left on the view (a swipe back or a pull in the middle of its motion), the new page stands
    // in its place: never off to the side or lowered, with only the photo behind it to see.
    endSwipeBack();
    if (node && (swipedBack || node.style.transform || node.classList.contains('is-swiping'))) {
      node.getAnimations().forEach((a) => a.cancel());
      node.style.transform = '';
      node.style.transition = '';
      node.classList.remove('is-swiping');
    }
    // Back up the section, the page comes back scrolled where it was left, as a navigation stack keeps it.
    const sameTab = before.section === section;
    const backUp = swipedBack || (sameTab && depth < before.depth);
    const scroll = backUp && before.key !== key ? scrollBehind(location.hash) : null;
    // A page come back to stands as it was left (as the copy under a swipe showed it): none of its blocks come in
    // again, as if it were opened anew. It stays so until the next page.
    node?.classList.toggle('is-still', backUp && before.key !== key);
    markRestored(scroll === null ? '' : location.hash);
    if (scroll !== null) window.scrollTo(0, scroll);
    if (node && swipedBack) {
      clearSwipedBack();
      return;
    }
    if (!node || before.key === key || reducedMotion()) return;
    if (sameTab && section === 'chats' && window.matchMedia('(min-width: 900px)').matches) return;
    // Another tab: the page's own blocks rise in one after another (motion.css), nothing to add.
    if (!sameTab) return;
    // Deeper on a phone: the page is pushed on from the right over the one it was opened from, as on iOS, and
    // stands whole as it comes, nothing in it rising in on its own.
    if ((depth > before.depth || opensOverLeft()) && pushIn(node)) {
      node.classList.add('is-still');
      return;
    }
    // Deeper or back within a tab: the view slides from the side it comes from. Only a slide: a fade of the
    // whole view would switch off the blur of every glass control in it until it ends (see motion.css).
    const from = depth >= before.depth ? 36 : -36;
    node.getAnimations().forEach((a) => a.cancel());
    node.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: 420, easing: EASE_OUT });
  }, [key, section, depth, view]);
}

const WALLS = {
  schedule: 'wall-schedule',
  membership: 'wall-membership',
  chats: 'wall-chats',
  profile: 'wall-profile',
  club: 'wall-club',
  calm: 'wall-calm',
  welcome: 'wall-welcome',
} as const;
export type Wall = keyof typeof WALLS;
/** The tab's photo: the phone's whole frame, or on a wide screen its top, softened so it does not show pixels. */
export const wallUrl = (wall: Wall, wide = false) => `./img/${WALLS[wall]}${wide && wall !== 'welcome' ? '-wide' : ''}.webp`;

/** The club's site: the cabinet lives under it, at /cabinet/. */
const SITE = '/';

/**
 * The profile's menu from the sidebar's foot, as Telegram's and ChatGPT's: who is signed in, the way to the
 * settings, the site and the search, and signing out at the bottom, in red.
 */
function MeMenu({ settings, close }: { settings: string; close: () => void }) {
  const item = (icon: IconName, label: string, run: () => void, i: number, danger = false) => (
    <button
      type="button"
      role="menuitem"
      class={`me-menu__item${danger ? ' is-danger' : ''}`}
      style={{ '--i': i } as Record<string, number>}
      onClick={() => {
        close();
        run();
      }}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
  return (
    <div class="me-menu" role="menu">
      {item('gear', 'Настройки', () => navigate(settings), 0)}
      {item('external', 'Сайт Tennis ID', () => window.open(SITE, '_blank', 'noopener'), 1)}
      <hr />
      {item(
        'logout',
        'Выйти',
        async () => {
          if (await confirmBox('Выйти из аккаунта?', undefined, 'Выйти')) void signOut();
        },
        2,
        true,
      )}
    </div>
  );
}

/** Which photo the page asks for, and whether darker (a pushed page): one layer under every page, see `WallLayer`. */
const wallNow = signal<{ wall: Wall | null; quiet: boolean }>({ wall: null, quiet: false });

/** A page's photo: set while the page is shown, taken away when it goes unless the next page asked for its own. */
export function useWall(wall: Wall | null | undefined, quiet = false): void {
  useLayoutEffect(() => {
    const mine = { wall: wall ?? null, quiet };
    wallNow.value = mine;
    noteQuiet(quiet);
    return () => {
      // A replacement page claims its wall in this commit. Keep the current photo painted until then.
      queueMicrotask(() => {
        if (wallNow.value !== mine) return;
        wallNow.value = { wall: null, quiet: false };
        noteQuiet(false);
      });
    };
  }, [wall, quiet]);
}

/**
 * The photo at the top of the cabinet, once for all its pages: going from page to page it stays where it is; a new
 * photo fades in over the old one and a pushed page only darkens it, so nothing blinks light and dark on the way.
 */
function WallLayer() {
  const { wall, quiet } = wallNow.value;
  const wide = useWide();
  const [layers, setLayers] = useState<{ wall: Wall; id: number; out: boolean; under: boolean; still: boolean }[]>([]);
  const next = useRef(0);
  // Back up a section (from a conversation to the list): the page come back to had its photo a moment ago, it is
  // there again at once instead of rising out of the dark.
  const parts = route.value.parts;
  const place = useRef({ section: parts[0] ?? '', depth: parts.length, back: false });
  if (place.current.section !== (parts[0] ?? '') || place.current.depth !== parts.length) {
    const back = place.current.section === (parts[0] ?? '') && parts.length < place.current.depth;
    place.current = { section: parts[0] ?? '', depth: parts.length, back };
  }
  useLayoutEffect(() => {
    setLayers((list) => {
      const top = list.filter((l) => !l.out).pop();
      if (top?.wall === wall) return list;
      // A new photo comes in over the old one, which stays whole under it until it is covered: the two fading at
      // once would let the dark through halfway. With no new photo the old one fades out.
      const kept = list.map((l) => ({ ...l, out: true, under: !!wall && (l.under || !l.out) }));
      // Come back by a swipe, the photo was already there under the finger: it stands at once, no fade in.
      const still = wallsSettling() || place.current.back;
      return wall ? [...kept, { wall, id: ++next.current, out: false, under: false, still }] : kept;
    });
  }, [wall]);
  useEffect(() => {
    if (!layers.some((l) => l.out)) return;
    const timer = window.setTimeout(() => setLayers((list) => list.filter((l) => !l.out)), 760);
    return () => window.clearTimeout(timer);
  }, [layers]);
  return (
    <div class="walls" aria-hidden="true">
      {layers.map((l) => (
        <div
          key={l.id}
          class={`wall${l.out ? ' is-out' : ''}${l.under ? ' is-under' : ''}${l.still ? ' is-still' : ''}`}
          style={{ backgroundImage: `url(${wallUrl(l.wall, wide)})` }}
        />
      ))}
      <div class={`walls__shade${quiet ? ' is-on' : ''}`} />
    </div>
  );
}

/**
 * The large title folds into a slim glass bar once the page scrolls it away, as on iOS and in Telegram: the
 * name of where you are stays on screen. Pages with their own bar (a pushed page, a chat) keep theirs.
 */
function TitleBar() {
  const [title, setTitle] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const view = document.querySelector('#main > .view');
      const heading = view?.querySelector<HTMLElement>('.page__title, [data-bar-title]');
      if (!heading || view?.querySelector('.subbar, .chat')) return setTitle(null);
      setTitle(heading.getBoundingClientRect().bottom < (bar.current?.offsetHeight ?? 48) ? heading.textContent : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('hashchange', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('hashchange', schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  // The last title stays in the bar while it fades out, so the words don't vanish before the glass does.
  const last = useRef('');
  if (title) last.current = title;
  return (
    <div ref={bar} class={`topbar${title ? ' is-on' : ''}`} aria-hidden="true">
      <b>{last.current}</b>
    </div>
  );
}

/** A tab's page: its photo fading into black at the top, the large title, the content. */
export function Page({
  title,
  wall,
  actions,
  back,
  wide,
  children,
  documentTitle,
  class: extra,
}: {
  /** The page's own layout class, for a wide screen's arrangement. */
  class?: string;
  title?: ComponentChildren;
  wall?: Wall;
  actions?: ComponentChildren;
  back?: { label: string; to: string };
  wide?: boolean;
  children: ComponentChildren;
  documentTitle?: string;
}) {
  useEffect(() => {
    const name = documentTitle ?? (typeof title === 'string' ? title : null);
    document.title = name ? `${name} — Tennis ID` : 'Личный кабинет — Tennis ID';
  }, [documentTitle, title]);
  useWall(wall);
  return (
    <>
      <div class={`page${wide ? ' page--wide' : ''}${extra ? ` ${extra}` : ''}`}>
        {back && (
          <a class="page__back" href={href(back.to)}>
            <Icon name="chevronLeft" />
            {back.label}
          </a>
        )}
        {(title || actions) && (
          <header class="page__head">
            {title ? <h1 class="page__title">{title}</h1> : <span />}
            {actions && <div class="page__actions">{actions}</div>}
          </header>
        )}
        {children}
      </div>
    </>
  );
}
