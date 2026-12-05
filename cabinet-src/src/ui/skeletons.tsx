import { Skeleton } from './kit';
import { wallUrl } from './shell';

/** The shape of the cabinet while it loads: the tab's photo, its title and grey blocks where the cards will be. */
export function CabinetSkeleton({ club }: { club?: boolean }) {
  return (
    <div class="shell" aria-busy="true" aria-label="Загрузка">
      <aside class="sidebar" aria-hidden="true">
        <span class="sidebar__brand">
          TENNIS&nbsp;ID<i>.</i>
        </span>
        <div class="sk-nav">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={20} width={`${60 + ((i * 17) % 30)}%`} />
          ))}
        </div>
      </aside>
      <main class="shell__main">
        <div class="wall" style={{ backgroundImage: `url(${wallUrl(club ? 'club' : 'schedule', window.matchMedia('(min-width: 900px)').matches)})` }} aria-hidden="true" />
        <div class={`page${club ? ' page--wide' : ''}`}>
          <header class="page__head">
            <h1 class="page__title">Расписание</h1>
          </header>
          {club ? <ClubBlocks /> : <PlayerBlocks />}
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

/** Rows of a list, while it loads. */
export function ListSkeleton({ rows = 5, avatar }: { rows?: number; avatar?: boolean }) {
  return (
    <div class="group" aria-busy="true" aria-label="Загрузка">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} class="row">
          {avatar && <Skeleton width={40} height={40} radius={20} style={{ flex: 'none' }} />}
          <span class="row__main">
            <Skeleton width={`${45 + ((i * 23) % 35)}%`} height={15} />
            <Skeleton width={`${30 + ((i * 31) % 40)}%`} height={12} style={{ marginTop: '6px' }} />
          </span>
        </div>
      ))}
    </div>
  );
}
