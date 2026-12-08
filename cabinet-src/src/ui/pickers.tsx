import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { addDays, addMonths, dayMonth, monthStart, monthTitle, parts, startOfDay, weekdayLong } from '../lib/moscow';
import { Icon } from './icons';
import { openMenu, openPopover } from './overlays';

/**
 * The cabinet's own choosers in place of the browser's: a select opens the cabinet's menu with a check on the
 * current choice, a time opens two short columns of hours and minutes, a day opens a month's calendar. They look
 * the same in every browser and on a phone, and keep the keyboard: Enter or Space opens, arrows move, Esc closes.
 */

export interface Choice<T> {
  value: T;
  label: string;
}

interface SelectProps<T> {
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  label: string;
  /** Text when nothing is chosen. */
  placeholder?: string;
  class?: string;
  /** The row's whole width opens the list, the value on its right: a field of a sheet. */
  row?: boolean;
}

export function Select<T extends string | number | null>({ value, options, onChange, label, placeholder, class: extra, row }: SelectProps<T>) {
  const current = options.find((o) => o.value === value);
  const open = (anchor: HTMLElement) =>
    openMenu(
      anchor,
      options.map((o) => ({ label: o.label, checked: o.value === value, run: () => o.value !== value && onChange(o.value) })),
      'end',
      row ? undefined : anchor.offsetWidth,
    );
  return (
    <button
      type="button"
      class={`picker${row ? ' picker--row' : ''}${extra ? ` ${extra}` : ''}`}
      aria-haspopup="listbox"
      aria-label={`${label}: ${current?.label ?? placeholder ?? ''}`}
      onClick={(e) => open(e.currentTarget)}
    >
      <span key={String(value)} class={`picker__value${current ? '' : ' is-empty'}`}>
        {current?.label ?? placeholder}
      </span>
      <Icon name="updown" class="picker__icon" />
    </button>
  );
}

// MARK: Time

const pad = (n: number) => String(n).padStart(2, '0');

export function TimeSelect({ value, onChange, label, step = 5, from = 6, to = 23 }: { value: string; onChange: (value: string) => void; label: string; step?: number; from?: number; to?: number }) {
  return (
    <button
      type="button"
      class="picker"
      aria-haspopup="dialog"
      aria-label={`${label}: ${value}`}
      onClick={(e) => openPopover(e.currentTarget, (close) => <TimePanel value={value} step={step} from={from} to={to} onPick={onChange} close={close} />, 'end', label)}
    >
      <span key={value} class="picker__value picker__value--time">
        {value}
      </span>
      <Icon name="updown" class="picker__icon" />
    </button>
  );
}

function TimePanel({ value, step, from, to, onPick, close }: { value: string; step: number; from: number; to: number; onPick: (value: string) => void; close: () => void }) {
  const [h0, m0] = value.split(':').map(Number);
  const [hour, setHour] = useState(Number.isFinite(h0) ? h0 : 19);
  const minute = Number.isFinite(m0) ? m0 : 0;
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const minutes = Array.from({ length: 60 / step }, (_, i) => i * step);
  const columns = useRef<HTMLDivElement>(null);
  // Each column opens scrolled to its choice, as a wheel would.
  useLayoutEffect(() => {
    columns.current?.querySelectorAll<HTMLElement>('.time-panel__col').forEach((col) => {
      const on = col.querySelector<HTMLElement>('.is-on');
      if (on) col.scrollTop = on.offsetTop - col.clientHeight / 2 + on.offsetHeight / 2;
    });
  }, []);
  return (
    <div class="time-panel" ref={columns}>
      <div class="time-panel__col" role="listbox" aria-label="Часы">
        {hours.map((h) => (
          <button
            key={h}
            type="button"
            role="option"
            aria-selected={h === hour}
            class={h === hour ? 'is-on' : undefined}
            data-autofocus={h === hour ? true : undefined}
            onClick={() => {
              setHour(h);
              onPick(`${pad(h)}:${pad(minute)}`);
            }}
          >
            {pad(h)}
          </button>
        ))}
      </div>
      <div class="time-panel__col" role="listbox" aria-label="Минуты">
        {minutes.map((m) => (
          <button
            key={m}
            type="button"
            role="option"
            aria-selected={m === minute}
            class={m === minute ? 'is-on' : undefined}
            onClick={() => {
              onPick(`${pad(hour)}:${pad(m)}`);
              close();
            }}
          >
            {pad(m)}
          </button>
        ))}
      </div>
    </div>
  );
}

// MARK: Calendar

/** Opens a month's calendar under an element; with `week`, the chosen day's whole week is marked. */
export function openCalendar(anchor: HTMLElement, value: number, onPick: (day: number) => void, week = false): void {
  openPopover(anchor, (close) => <CalendarPanel value={value} week={week} onPick={(d) => (onPick(d), close())} />, 'start', 'Календарь');
}

function CalendarPanel({ value, week, onPick }: { value: number; week: boolean; onPick: (day: number) => void }) {
  const [month, setMonth] = useState(monthStart(value));
  const [direction, setDirection] = useState<'next' | 'prev' | null>(null);
  const today = startOfDay(Date.now());
  const first = parts(month);
  const gridStart = addDays(month, 1 - first.weekday);
  const chosenWeek = addDays(startOfDay(value), 1 - parts(value).weekday);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  // Six rows only when the month needs them.
  const rows = parts(days[35]).month === first.month ? 6 : 5;
  const turn = (by: number) => {
    setDirection(by > 0 ? 'next' : 'prev');
    setMonth(addMonths(month, by));
  };
  const onKey = (event: KeyboardEvent) => {
    const at = Number((document.activeElement as HTMLElement | null)?.dataset.day);
    if (!at) return;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!by) return;
    event.preventDefault();
    const next = addDays(at, by);
    if (parts(next).month !== first.month) turn(by > 0 ? 1 : -1);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus());
  };
  return (
    <div class="calendar" onKeyDown={onKey}>
      <div class="calendar__head">
        <button type="button" class="calendar__arrow" aria-label="Предыдущий месяц" onClick={() => turn(-1)}>
          <Icon name="chevronLeft" />
        </button>
        <b key={month} class={direction ? `is-${direction}` : undefined}>
          {monthTitle(month)} {first.year !== parts(today).year ? first.year : ''}
        </b>
        <button type="button" class="calendar__arrow" aria-label="Следующий месяц" onClick={() => turn(1)}>
          <Icon name="chevronRight" />
        </button>
      </div>
      <div class="calendar__weekdays" aria-hidden="true">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      {/* A group of buttons, not a grid: a grid without rows and cells is empty to Safari's VoiceOver (a real
          iPhone gave the month no days at all). Each day says its whole date, the number alone tells nothing. */}
      <div key={month} class={`calendar__grid${direction ? ` is-${direction}` : ''}`} role="group" aria-label={`${monthTitle(month)} ${first.year}`}>
        {days.slice(0, rows * 7).map((day, i) => {
          const p = parts(day);
          const outside = p.month !== first.month;
          const inWeek = week && addDays(day, 1 - p.weekday) === chosenWeek;
          const chosen = day === startOfDay(value);
          const cls = [
            outside && 'is-outside',
            day === today && 'is-today',
            chosen && 'is-chosen',
            inWeek && 'is-week',
            inWeek && i % 7 === 0 && 'is-week-start',
            inWeek && i % 7 === 6 && 'is-week-end',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={day}
              type="button"
              class={cls || undefined}
              data-day={day}
              data-autofocus={chosen ? true : undefined}
              aria-pressed={chosen}
              aria-label={`${dayMonth(day)}, ${weekdayLong(day).toLowerCase()}${day === today ? ', сегодня' : ''}`}
              tabIndex={chosen ? 0 : -1}
              onClick={() => onPick(day)}
            >
              {p.day}
            </button>
          );
        })}
      </div>
      <button type="button" class="calendar__today" onClick={() => onPick(today)}>
        Сегодня
      </button>
    </div>
  );
}
