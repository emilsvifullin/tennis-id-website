import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { digits } from '../../lib/format';
import { fullName } from '../../lib/models';
import { navigate } from '../../lib/router';
import { loadPlayers, players, valueOf } from '../../state/admin';
import { Icon, type IconName } from '../../ui/icons';
import { Avatar } from '../../ui/kit';
import { useLayer } from '../../ui/overlays';

/**
 * ⌘K (Ctrl+K) anywhere in the club's cabinet: one field that finds a player by name or number and any page by its
 * name, the arrows move, Enter opens — as in Linear, Raycast and Telegram's search, the keyboard never leaves.
 */
export const commandOpen = signal(false);

export function toggleCommand(): void {
  commandOpen.value = !commandOpen.value;
}

/**
 * Listens for ⌘K / Ctrl+K while the admin cabinet is open: from the first frame it shows (a layout effect, not one
 * after the paint, so a press as the panel appears is not lost).
 */
export function useCommandKey(): void {
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === 'KeyK') {
        event.preventDefault();
        toggleCommand();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

interface Item {
  id: string;
  kind: 'page' | 'player';
  title: string;
  detail?: string;
  icon?: IconName;
  avatar?: string | null;
  to: string;
}

const PAGES: Item[] = (
  [
  { title: 'Расписание', icon: 'calendar', to: 'schedule', detail: 'Занятия по дням' },
  { title: 'Все игроки', icon: 'people', to: 'players/all' },
  { title: 'Заявки на пробное', icon: 'ball', to: 'players/trials' },
  { title: 'Смена частоты', icon: 'updown', to: 'players/frequency' },
  { title: 'Ждут оплаты', icon: 'ruble', to: 'players/payments' },
  { title: 'Лист ожидания', icon: 'hourglass', to: 'players/waiting' },
  { title: 'Чаты', icon: 'chat', to: 'chats' },
  { title: 'Группы и корты', icon: 'people', to: 'settings/groups', detail: 'Настройки' },
  { title: 'История оплат', icon: 'ruble', to: 'settings/payments', detail: 'Настройки' },
  { title: 'Реквизиты для переводов', icon: 'ruble', to: 'settings/transfer', detail: 'Настройки' },
  { title: 'Уведомления', icon: 'gear', to: 'settings/notifications', detail: 'Настройки' },
  { title: 'Настройки', icon: 'gear', to: 'settings' },
  ] as { title: string; icon: IconName; to: string; detail?: string }[]
).map((p) => ({ ...p, id: `page:${p.to}`, kind: 'page' as const }));

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

export function CommandHost() {
  // Closing keeps the palette a moment longer, for its way out.
  const [shown, setShown] = useState<'open' | 'leaving' | null>(null);
  const open = commandOpen.value;
  useEffect(() => {
    if (open) return setShown('open');
    setShown((s) => (s ? 'leaving' : null));
    const timer = window.setTimeout(() => setShown(null), 160);
    return () => window.clearTimeout(timer);
  }, [open]);
  return shown ? <Palette leaving={shown === 'leaving'} close={() => (commandOpen.value = false)} /> : null;
}

function Palette({ leaving, close }: { leaving: boolean; close: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  useLayer(panel, close);
  useEffect(() => {
    if (players.value.state !== 'loaded') void loadPlayers('');
  }, []);

  const roster = valueOf(players.value);
  const items = useMemo(() => {
    const q = norm(query.trim());
    const qDigits = digits(query);
    const people: Item[] = (roster ?? [])
      .filter((p) => p.role === 'player')
      .filter((p) => !q || norm(fullName(p)).includes(q) || norm(p.email).includes(q) || (qDigits.length >= 3 && digits(p.phone).includes(qDigits)))
      .slice(0, q ? 8 : 5)
      .map((p) => ({
        id: `player:${p.id}`,
        kind: 'player',
        title: fullName(p),
        detail: p.groups.map((g) => g.title).join(', ') || 'Без группы',
        avatar: p.avatar_path,
        to: `players/${p.id}`,
      }));
    const pages = PAGES.filter((p) => !q || norm(p.title).includes(q) || norm(p.detail ?? '').includes(q));
    // With words typed, people first: a name is what one usually types; with none, the pages lead.
    return q ? [...people, ...pages] : [...pages.slice(0, 7), ...people];
  }, [query, roster]);

  useLayoutEffect(() => setAt(0), [query]);
  // The chosen row stays in view as the arrows move it.
  useLayoutEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${at}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    close();
    // The palette's history entry becomes the page's: Back returns to where ⌘K was pressed, not to the palette.
    navigate(item.to, { replace: true });
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const by = event.key === 'ArrowDown' ? 1 : -1;
      setAt((i) => (items.length ? (i + by + items.length) % items.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(items[at]);
    }
  };

  const groups: { title: string; kind: Item['kind'] }[] = query.trim()
    ? [
        { title: 'Игроки', kind: 'player' },
        { title: 'Разделы', kind: 'page' },
      ]
    : [
        { title: 'Разделы', kind: 'page' },
        { title: 'Игроки', kind: 'player' },
      ];

  return (
    <div class={`palette${leaving ? ' is-leaving' : ''}`} data-layer onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={panel} class="palette__panel" role="dialog" aria-modal="true" aria-label="Поиск" tabIndex={-1} onKeyDown={onKey}>
        <label class="palette__field">
          <Icon name="search" />
          <input
            data-autofocus
            type="text"
            value={query}
            placeholder="Игрок, номер или раздел"
            autoComplete="off"
            spellcheck={false}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[at] ? `palette-${at}` : undefined}
            onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          />
          <kbd>esc</kbd>
        </label>
        <div ref={list} id="palette-list" class="palette__list" role="listbox" aria-label="Результаты">
          {!items.length && <p class="palette__empty">Ничего не нашлось</p>}
          {groups.map((group) => {
            const rows = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind === group.kind);
            if (!rows.length) return null;
            return (
              <div key={group.kind} class="palette__group" role="group" aria-label={group.title}>
                <div class="palette__heading">{group.title}</div>
                {rows.map(({ item, index }) => (
                  <button
                    key={item.id}
                    id={`palette-${index}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === at}
                    data-index={index}
                    class={`palette__item${index === at ? ' is-on' : ''}`}
                    style={{ '--i': index } as Record<string, number>}
                    onPointerMove={() => index !== at && setAt(index)}
                    onClick={() => go(item)}
                  >
                    {item.kind === 'player' ? (
                      <Avatar name={item.title} path={item.avatar ?? null} size={30} />
                    ) : (
                      <span class="palette__icon">
                        <Icon name={item.icon ?? 'chevronRight'} />
                      </span>
                    )}
                    <span class="palette__title">{item.title}</span>
                    {item.detail && <span class="palette__detail">{item.detail}</span>}
                    <kbd class="palette__enter" aria-hidden="true">
                      ↵
                    </kbd>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div class="palette__foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> выбрать
          </span>
          <span>
            <kbd>↵</kbd> открыть
          </span>
          <span class="palette__foot-end">
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}</kbd>
            <kbd>K</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
