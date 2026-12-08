import { route } from '../lib/router';
import { Skeleton } from './kit';
import { wallUrl, type Wall } from './shell';

/** The tabs a cabinet can open on: a notification or a link opens one directly, a cold start the schedule. */
const PLAYER_TABS: Record<string, { title: string; wall: Wall }> = {
  schedule: { title: 'Расписание', wall: 'schedule' },
  membership: { title: 'Абонемент', wall: 'membership' },
  chat: { title: 'Чаты', wall: 'chats' },
  settings: { title: 'Настройки', wall: 'profile' },
};
const CLUB_TABS: Record<string, { title: string; wall: Wall }> = {
  schedule: { title: 'Расписание', wall: 'club' },
  players: { title: 'Игроки', wall: 'club' },
  chats: { title: 'Чаты', wall: 'club' },
  settings: { title: 'Настройки', wall: 'club' },
};

/**
 * The shape of the cabinet while it loads: the photo and the title of the tab it opens on, grey blocks where the cards
 * will be. The schedule has its own shape (the week and the day); the other tabs, rows of cards.
 */
export function CabinetSkeleton({ club }: { club?: boolean }) {
  const name = route.value.parts[0] ?? 'schedule';
  const tabs = club ? CLUB_TABS : PLAYER_TABS;
  const tab = tabs[name] ?? tabs.schedule;
  const schedule = tab === tabs.schedule;
  return (
    <div class="shell" aria-busy="true" aria-label="Загрузка">
      <aside class="sidebar" aria-hidden="true">
        {/* As the real sidebar's: the wordmark in its own box (the brand row spreads its children apart). */}
        <span class="sidebar__brand">
          <span>
            TENNIS&nbsp;ID<i>.</i>
          </span>
        </span>
        {club && <Skeleton height={40} radius={12} style={{ margin: '-8px 0 18px' }} />}
        {/* Three sections: settings live in the profile's menu at the foot, not in the list. */}
        <div class="sk-nav">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={20} width={`${60 + ((i * 17) % 30)}%`} />
          ))}
        </div>
      </aside>
      <main class="shell__main">
        <div class="wall" style={{ backgroundImage: `url(${wallUrl(tab.wall, window.matchMedia('(min-width: 900px)').matches)})` }} aria-hidden="true" />
        <div class={`page${club && schedule ? ' page--wide' : ''}`}>
          <header class="page__head">
            <h1 class="page__title">{tab.title}</h1>
          </header>
          {!schedule ? <ListBlocks /> : club ? <ClubBlocks /> : <PlayerBlocks />}
        </div>
      </main>
      <div class="tabbar tabbar--skeleton" aria-hidden="true" />
    </div>
  );
}

function PlayerBlocks() {
  return (
    <>
      <div class="weekbar">
        <Skeleton width={150} height={40} radius={20} />
        <span class="weekbar__space" />
        <Skeleton width={88} height={40} radius={20} />
      </div>
      <div class="week week--player">
        <div class="week__days">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} height={82} radius={18} />
          ))}
        </div>
      </div>
      <div class="plate plate--pad">
        <Skeleton width={90} height={16} />
        <Skeleton width={180} height={44} style={{ marginTop: '10px' }} />
        <Skeleton height={56} style={{ marginTop: '18px' }} />
        <Skeleton height={110} radius={20} style={{ marginTop: '14px' }} />
        <Skeleton height={52} radius={26} style={{ marginTop: '14px' }} />
      </div>
    </>
  );
}

function ClubBlocks() {
  return (
    <div class="stack">
      <Skeleton height={44} radius={14} />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} class="plate plate--pad">
          <Skeleton width="40%" height={18} />
          <Skeleton width="70%" height={14} style={{ marginTop: '10px' }} />
        </div>
      ))}
    </div>
  );
}

/** Any other tab: a card of rows, as its lists and settings are drawn. */
function ListBlocks() {
  return (
    <div class="plate plate--pad">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: i ? '18px' : 0 }}>
          <Skeleton width={40} height={40} radius={20} />
          <span style={{ flex: 1, display: 'grid', gap: '8px' }}>
            <Skeleton width={[150, 120, 170, 135][i]} height={15} />
            <Skeleton width={[90, 110, 70, 100][i]} height={12} />
          </span>
        </div>
      ))}
    </div>
  );
}
