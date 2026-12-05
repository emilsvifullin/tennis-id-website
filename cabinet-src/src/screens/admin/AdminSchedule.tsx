import { signal, useSignalEffect } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { messageOf } from '../../lib/errors';
import type { AdminSession } from '../../lib/models';
import { addDays, dayMonth, monthEnd, ms, parts, startOfDay, time } from '../../lib/moscow';
import { onRefresh } from '../../lib/refresh';
import { navigate } from '../../lib/router';
import {
  cancelDay as cancelDayCall,
  catalog,
  generateAll,
  loadCatalog,
  loadSessions,
  scheduleRevision,
  valueOf,
  weekSessions,
  weekStart,
} from '../../state/admin';
import { useWeekSwipe } from '../../ui/gestures';
import { Icon } from '../../ui/icons';
import { Button, Skeleton } from '../../ui/kit';
import { infoBox, openMenu, Sheet, useSheet } from '../../ui/overlays';
import { openCalendar, Select } from '../../ui/pickers';
import { Page } from '../../ui/shell';
import { openSession } from './AdminSession';
import { Check, Empty, LoadFailed, capitalized, day as dayText, groupColor, slotText, TabTitle, weekRange } from './parts';

/**
 * The club's schedule a week at a time, as the app's `AdminScheduleView`: the week's days in a strip, the chosen
 * day's trainings under it. Arrows, a swipe of the list and the keyboard move between days and weeks; «Сегодня»
 * comes back; the range opens a calendar to jump anywhere.
 */

const today = () => startOfDay(Date.now());
const chosenDay = signal(today());
const weeks = signal<Map<number, AdminSession[]>>(new Map());
const failed = signal<string | null>(null);
/** Which way the last move went: the day's list slides in from that side. */
const direction = signal<'next' | 'prev' | null>(null);
/** Which way the last change of week went: only then does the strip slide, a day within the week only moves the plaque. */
const weekDirection = signal<'next' | 'prev' | null>(null);

function setWeek(start: number, list: AdminSession[]): void {
  const next = new Map(weeks.value);
  next.set(start, list);
  weeks.value = next;
}

async function load(start: number, quietly = false): Promise<void> {
  try {
    setWeek(start, await weekSessions(start));
    if (!quietly) failed.value = null;
  } catch (error) {
    if (!quietly && !weeks.value.has(start)) failed.value = messageOf(error);
  }
}

async function prefetch(start: number): Promise<void> {
  for (const offset of [7, -7]) {
    const other = addDays(start, offset);
    if (!weeks.value.has(other)) await load(other, true);
  }
}

/** The day's card changes as the sheet closes; the server follows, and it goes back if the server refuses. */
export function replaceSession(changed: AdminSession): void {
  const start = weekStart(ms(changed.starts_at));
  const list = weeks.value.get(start);
  if (list) setWeek(start, list.map((s) => (s.id === changed.id ? changed : s)));
}

export async function reloadWeeks(): Promise<void> {
  const start = weekStart(chosenDay.value);
  weeks.value = new Map([...weeks.value].filter(([key]) => key === start));
  await load(start);
  void loadSessions();
  void prefetch(start);
}

function go(target: number): void {
  const next = startOfDay(target);
  if (next === chosenDay.value) return;
  direction.value = next > chosenDay.value ? 'next' : 'prev';
  if (weekStart(next) !== weekStart(chosenDay.value)) weekDirection.value = direction.value;
  chosenDay.value = next;
}

export function AdminSchedule() {
  const selected = chosenDay.value;
  const start = weekStart(selected);
  const week = weeks.value.get(start);
  const [plans, setPlans] = useState(false);
  const [cancelsDay, setCancelsDay] = useState(false);
  const now = Date.now();

  useEffect(() => {
    void load(start).then(() => prefetch(start));
  }, [start]);

  useEffect(() => {
    void loadSessions();
    if (catalog.value.state === 'failed') void loadCatalog();
    return onRefresh(reloadWeeks);
  }, []);

  // A group closed, edited or laid out elsewhere in the cabinet: the weeks fetched before are stale.
  const firstRevision = useRef(scheduleRevision.value);
  useSignalEffect(() => {
    if (scheduleRevision.value !== firstRevision.current) {
      firstRevision.current = scheduleRevision.value;
      void reloadWeeks();
    }
  });

  const daySessions = (week ?? []).filter((s) => startOfDay(ms(s.starts_at)) === selected).sort((a, b) => ms(a.starts_at) - ms(b.starts_at));
  const cancellable = daySessions.filter((s) => !s.club_cancelled && ms(s.starts_at) > now);
  // Trainings that already began cannot be cancelled: the day's menu then offers only what is left of it.
  const started = daySessions.some((s) => !s.club_cancelled && ms(s.starts_at) <= now);

  // Arrows on the keyboard move the day; with Shift, the week.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('[data-layer]')) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const sign = event.key === 'ArrowRight' ? 1 : -1;
      go(addDays(chosenDay.value, sign * (event.shiftKey ? 7 : 1)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shiftWeek = (by: number) => {
    const target = addDays(start, by * 7);
    go(weekStart(today()) === target ? today() : addDays(selected, by * 7));
  };

  // A swipe of the day's list turns the day, as the app's drag does: the list follows the finger, and past a third
  // of the way (or with a quick flick) the next day comes in from that side; otherwise it settles back.
  const swipe = useRef<{ x: number; y: number; id: number; t: number; dx: number; on: boolean } | null>(null);
  const dayRef = useRef<HTMLDivElement>(null);
  const page = () => dayRef.current?.firstElementChild as HTMLElement | null;
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') return;
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId, t: performance.now(), dx: 0, on: false };
  };
  const onPointerMove = (event: PointerEvent) => {
    const s = swipe.current;
    if (!s || s.id !== event.pointerId) return;
    const dx = event.clientX - s.x;
    const dy = event.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) s.on = true;
      else if (Math.abs(dy) > 10) swipe.current = null;
      if (!s.on) return;
    }
    s.dx = dx;
    const node = page();
    if (node) {
      node.style.transition = 'none';
      node.style.transform = `translateX(${dx * 0.85}px)`;
      node.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 600));
    }
  };
  const settle = () => {
    const node = page();
    if (!node) return;
    node.style.transition = 'transform 0.36s var(--ease-smooth), opacity 0.3s var(--ease)';
    node.style.transform = '';
    node.style.opacity = '';
  };
  const onPointerUp = (event: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== event.pointerId || !s.on) return;
    const width = dayRef.current?.clientWidth ?? 360;
    const speed = Math.abs(s.dx) / Math.max(1, performance.now() - s.t);
    if (Math.abs(s.dx) > width / 3 || (Math.abs(s.dx) > 40 && speed > 0.5)) go(addDays(selected, s.dx < 0 ? 1 : -1));
    else settle();
  };

  const menu = (anchor: HTMLElement) =>
    openMenu(anchor, [
      { label: 'Группы и корты', icon: 'people', run: () => navigate('settings/groups') },
      { label: 'Составить расписание', icon: 'calendarPlus', run: () => setPlans(true) },
      ...(cancellable.length
        ? [{ label: `${started ? 'Отменить оставшиеся' : 'Отменить день'} · ${capitalized(dayText(selected))}`, icon: 'calendarMinus' as const, danger: true, separated: true, run: () => setCancelsDay(true) }]
        : []),
    ]);

  return (
    <Page wall="club" wide documentTitle="Расписание">
      <div class="admin-schedule">
        <TabTitle title="Расписание">
          <button type="button" class="icon-btn" aria-label="Действия с расписанием" aria-haspopup="menu" onClick={(e) => menu(e.currentTarget)}>
            <Icon name="more" />
          </button>
        </TabTitle>

        <div class="weekbar">
          <button
            type="button"
            class="capsule weekbar__range"
            aria-label={`Неделя ${weekRange(start)}, выбрать дату`}
            aria-haspopup="dialog"
            onClick={(e) => openCalendar(e.currentTarget, selected, go, true)}
          >
            <span key={start} class="fade-in">
              {weekRange(start)}
            </span>
            <Icon name="chevronDown" />
          </button>
          <span class="weekbar__space" />
          {selected !== today() && (
            <button type="button" class="capsule weekbar__today" onClick={() => go(today())}>
              Сегодня
            </button>
          )}
          <div class="capsule weekbar__arrows">
            <button type="button" aria-label="Предыдущая неделя" onClick={() => shiftWeek(-1)}>
              <Icon name="chevronLeft" />
            </button>
            <button type="button" aria-label="Следующая неделя" onClick={() => shiftWeek(1)}>
              <Icon name="chevronRight" />
            </button>
          </div>
        </div>

        <WeekStrip start={start} selected={selected} week={week} onWeek={shiftWeek} />

        <div
          ref={dayRef}
          class="admin-day"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            swipe.current = null;
            settle();
          }}
        >
          <div key={selected} class={`admin-day__page${direction.value ? ` is-${direction.value}` : ''}`}>
            <DayList week={week} sessions={daySessions} onPlan={() => setPlans(true)} />
          </div>
        </div>
      </div>
      {plans && <PlanSheet onClose={() => setPlans(false)} />}
      {cancelsDay && <CancelDaySheet day={selected} sessions={cancellable} rest={started} onClose={() => setCancelsDay(false)} />}
    </Page>
  );
}

function WeekStrip({ start, selected, week, onWeek }: { start: number; selected: number; week?: AdminSession[]; onWeek: (by: number) => void }) {
  const index = Math.round((selected - start) / 86400000);
  const now = today();
  const swipe = useWeekSwipe(onWeek);
  return (
    <div class="week" role="tablist" aria-label="Дни недели" {...swipe.handlers}>
      <div ref={swipe.days} key={start} class={`week__days${weekDirection.value ? ` is-${weekDirection.value}` : ''}`}>
        <span class="week__plaque" style={{ '--i': index } as Record<string, number>} aria-hidden="true" />
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(start, i);
          const ofDay = (week ?? []).filter((s) => startOfDay(ms(s.starts_at)) === date);
          const busy = ofDay.some((s) => !s.club_cancelled);
          const calledOff = !busy && ofDay.length > 0;
          const chosen = date === selected;
          const p = parts(date);
          return (
            <button
              key={date}
              type="button"
              role="tab"
              aria-selected={chosen}
              class={`week__day${chosen ? ' is-chosen' : ''}${date === now ? ' is-today' : ''}`}
              aria-label={`${capitalized(dayText(date))}${busy ? ', есть тренировки' : ''}`}
              onClick={() => go(date)}
            >
              <span class="week__weekday">{['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][p.weekday - 1]}</span>
              <span class="week__date">{p.day}</span>
              <i class={busy ? 'is-busy' : calledOff ? 'is-off' : undefined} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DayList({ week, sessions, onPlan }: { week?: AdminSession[]; sessions: AdminSession[]; onPlan: () => void }) {
  if (!week && failed.value) return <LoadFailed text={failed.value} onRetry={() => load(weekStart(chosenDay.value))} />;
  if (!week) {
    return (
      <div class="admin-cards" aria-busy="true" aria-label="Загрузка">
        {[0, 1, 2].map((i) => (
          <div key={i} class="admin-session admin-session--skeleton">
            <div class="admin-session__clock">
              <Skeleton width={52} height={20} />
              <Skeleton width={40} height={14} />
            </div>
            <span class="admin-session__stripe" />
            <div class="admin-session__main">
              <Skeleton width={[150, 120, 170][i]} height={17} />
              <Skeleton width={[190, 160, 210][i]} height={14} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (!sessions.length) {
    const groups = valueOf(catalog.value)?.groups;
    const noGroups = groups ? groups.length === 0 : false;
    const emptyWeek = week.length === 0;
    return (
      <Empty
        icon="calendar"
        title="Тренировок нет"
        text={noGroups ? 'Создайте группы, и их занятия появятся в расписании.' : emptyWeek ? 'Занятия групп добавляются сами каждую ночь. Можно составить расписание и сейчас.' : undefined}
        action={
          noGroups ? (
            <Button size="md" onClick={() => navigate('settings/groups')}>
              Создать группу
            </Button>
          ) : emptyWeek ? (
            <Button size="md" onClick={onPlan}>
              Составить расписание
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <div class="admin-cards">
      {sessions.map((s, i) => (
        <SessionCard key={s.id} index={i} session={s} onOpen={() => openSession(s, null, (changed) => replaceSession(changed))} />
      ))}
    </div>
  );
}

/** A training of the day: when it starts and ends, the group's colour, who coaches and where, how full it is. */
export function SessionCard({ session, onOpen, index = 0 }: { session: AdminSession; onOpen: () => void; index?: number }) {
  const at = ms(session.starts_at);
  const end = at + session.duration_minutes * 60000;
  const full = session.load >= session.group.capacity;
  const off = session.club_cancelled;
  return (
    <button type="button" class={`admin-session${off ? ' is-off' : ''}`} style={{ '--i': index } as Record<string, number>} onClick={onOpen}>
      <span class="admin-session__clock">
        <b>{time(at)}</b>
        <span>{time(end)}</span>
      </span>
      <span class="admin-session__stripe" style={off ? undefined : { background: groupColor(session.group.id) }} />
      <span class="admin-session__main">
        <span class="admin-session__top">
          <span class="admin-session__title">{session.group.title}</span>
          {off ? (
            <span class="cancel-badge">Отменено</span>
          ) : (
            <span class={`load${full ? ' is-full' : ''}`} aria-label={`Записано ${session.load} из ${session.group.capacity}`}>
              {session.load}/{session.group.capacity}
            </span>
          )}
        </span>
        {off && session.cancel_note?.trim() && <span class="admin-session__note">{session.cancel_note.trim()}</span>}
        <span class="admin-session__meta">
          {session.group.coach_name && (
            <span>
              <Icon name="person" />
              {session.group.coach_name}
            </span>
          )}
          <span>
            <Icon name="pin" />
            {session.court.name}
          </span>
        </span>
      </span>
      {!off && (
        <span class="admin-session__seats" aria-hidden="true">
          <span class="seats">
            {Array.from({ length: Math.min(session.group.capacity, 16) }, (_, i) => (
              <i key={i} class={i < session.load ? 'is-on' : undefined} style={{ '--s': i } as Record<string, number>} />
            ))}
          </span>
          <span class={`seats__count${full ? ' is-full' : ''}`}>{full ? 'Мест нет' : `${session.load} из ${session.group.capacity}`}</span>
        </span>
      )}
      <Icon name="chevronRight" class="admin-session__go" />
    </button>
  );
}

// MARK: Laying out and calling off in bulk

/** The last day of the month `offset` months from now. */
function lastOfMonth(offset: number): number {
  const p = parts(Date.now());
  return addDays(monthEnd(Date.UTC(p.year, p.month + offset, 15) - 3 * 3600_000), -1);
}

/** «Составить расписание»: every open group's trainings, or the chosen ones', laid out to the end of a month. */
function PlanSheet({ onClose }: { onClose: () => void }) {
  const groups = valueOf(catalog.value)?.groups ?? [];
  const [months, setMonths] = useState(1);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const picked = chosen ?? new Set(groups.map((g) => g.id));
  useEffect(() => {
    if (catalog.value.state === 'failed') void loadCatalog();
  }, []);
  return (
    <Sheet title="Расписание" onClose={onClose} footer={<PlanButton groups={groups.length} picked={picked} months={months} />}>
      <h3 class="admin-section admin-section--sheet">Период</h3>
      <div class="admin-options">
        {[0, 1, 2].map((offset) => (
          <button key={offset} type="button" class={`option${months === offset ? ' is-on' : ''}`} aria-pressed={months === offset} onClick={() => setMonths(offset)}>
            <span>по {dayMonth(lastOfMonth(offset))}</span>
            <Check on={months === offset} />
          </button>
        ))}
      </div>
      <h3 class="admin-section admin-section--sheet">Группы</h3>
      <div class="admin-options">
        {!groups.length && <p class="admin-muted">Нет групп</p>}
        {groups.map((g) => {
          const on = picked.has(g.id);
          return (
            <button
              key={g.id}
              type="button"
              class={`option option--group${on ? ' is-on' : ''}`}
              aria-pressed={on}
              onClick={() => {
                const next = new Set(picked);
                if (on) next.delete(g.id);
                else next.add(g.id);
                setChosen(next);
              }}
            >
              <i class="dot" style={{ background: groupColor(g.id) }} />
              <span class="option__text">
                <span>{g.title}</span>
                <small>{slotText(g.weekday, g.starts_at)}</small>
              </span>
              <Check on={on} />
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

function PlanButton({ groups, picked, months }: { groups: number; picked: Set<string>; months: number }) {
  const sheet = useSheet();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      block
      busy={busy}
      disabled={!picked.size}
      onClick={async () => {
        setBusy(true);
        const made = await generateAll(picked.size === groups ? null : [...picked], lastOfMonth(months));
        setBusy(false);
        if (made === null) return;
        sheet.dismiss();
        void infoBox(made === 0 ? 'Тренировки уже в расписании' : `Добавлено тренировок: ${made}`);
      }}
    >
      Составить
    </Button>
  );
}

/** «Отмена дня»: one reason for every training of the day still ahead, on one court or on all. */
function CancelDaySheet({ day, sessions, rest, onClose }: { day: number; sessions: AdminSession[]; rest: boolean; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [court, setCourt] = useState<string | null>(null);
  const courts = sessions.map((s) => s.court).filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i);
  const affected = sessions.filter((s) => !court || s.court.id === court);
  return (
    <Sheet title={rest ? 'Отмена оставшихся' : 'Отмена дня'} onClose={onClose} footer={<CancelDayButton day={day} note={note} court={court} affected={affected} />}>
      <h3 class="admin-section admin-section--sheet">{capitalized(dayText(day))}</h3>
      <div class="fields">
        <div class="field">
          <textarea rows={3} placeholder="Причина, её увидят игроки" value={note} maxLength={500} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
        </div>
      </div>
      <p class="admin-foot">Игроки выберут замену или отработку.</p>
      {courts.length > 1 && (
        <div class="fields admin-gap">
            <div class="field field--labeled">
            <span>Корт</span>
            <Select label="Корт" value={court} options={[{ value: null, label: 'Все корты' }, ...courts.map((c) => ({ value: c.id as string | null, label: c.name }))]} onChange={setCourt} />
          </div>
        </div>
      )}
      <h3 class="admin-section admin-section--sheet">Будут отменены</h3>
      <div class="group group--sheet">
        {affected.map((s) => (
          <div key={s.id} class="row">
            <i class="dot" style={{ background: groupColor(s.group.id) }} />
            <span class="row__main">
              <span class="row__title">
                {time(ms(s.starts_at))} · {s.group.title}
              </span>
            </span>
            <span class="row__value">{s.load} чел.</span>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

function CancelDayButton({ day, note, court, affected }: { day: number; note: string; court: string | null; affected: AdminSession[] }) {
  const sheet = useSheet();
  return (
    <Button
      block
      kind="glass"
      class="btn--danger"
      disabled={!affected.length}
      onClick={() => {
        // The day's cards cross out as the sheet closes; the server follows, and they come back if it refuses.
        for (const s of affected) replaceSession({ ...s, club_cancelled: true, cancel_note: note.trim() || null });
        sheet.dismiss();
        void cancelDayCall(day, note.trim(), court).then(() => reloadWeeks());
      }}
    >
      Отменить
    </Button>
  );
}
