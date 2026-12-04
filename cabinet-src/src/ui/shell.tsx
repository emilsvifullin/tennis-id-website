import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { href } from '../lib/router';
import { Icon, type IconName } from './icons';
import { Avatar } from './kit';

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
}: {
  tabs: Tab[];
  active: string;
  children: ComponentChildren;
  me?: { name: string; avatar: string | null };
  role?: string;
  /** A conversation fills the screen down to the tab bar, its composer over it. */
  chat?: boolean;
}) {
  return (
    <div class={`shell${chat ? ' shell--chat' : ''}`}>
      <aside class="sidebar" aria-label="Разделы">
        <a class="sidebar__brand" href={href(tabs[0].id)}>
          TENNIS&nbsp;ID<i>.</i>
        </a>
        {role && <div class="sidebar__role mono dim">{role}</div>}
        <nav>
          {tabs.map((tab) => (
            <a key={tab.id} href={href(tab.id)} aria-current={tab.id === active ? 'page' : undefined}>
              <Icon name={tab.icon} />
              <span>{tab.label}</span>
              {!!tab.badge && <span class="badge">{tab.badge > 99 ? '99+' : tab.badge}</span>}
            </a>
          ))}
        </nav>
        {me && (
          <div class="sidebar__foot">
            <div class="sidebar__me">
              <Avatar name={me.name} path={me.avatar} size={32} />
              <span>{me.name}</span>
            </div>
          </div>
        )}
      </aside>
      <main class="shell__main" id="main">
        {children}
      </main>
      <nav class="tabbar" aria-label="Разделы">
        {tabs.map((tab) => (
          <a key={tab.id} href={href(tab.id)} aria-current={tab.id === active ? 'page' : undefined}>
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
    </div>
  );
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
export const wallUrl = (wall: Wall) => `./img/${WALLS[wall]}.webp`;

/** A tab's page: its photo fading into black at the top, the large title, the content. */
export function Page({
  title,
  wall,
  actions,
  back,
  wide,
  children,
  documentTitle,
}: {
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
  return (
    <>
      {wall && <div class="wall" style={{ backgroundImage: `url(${wallUrl(wall)})` }} aria-hidden="true" />}
      <div class={`page${wide ? ' page--wide' : ''}`}>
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
