import { useEffect, useRef, useState } from 'preact/hooks';
import { count, DAYS, plural } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import type { Court } from '../../lib/models';
import { addDays, dayMonth, dayMonthDigits, daysBetween, monthName, monthStart, parts, startOfDay, time, trainingDate, weekdayShort, weekRange, weekRangeShort } from '../../lib/moscow';
import {
  CANCEL_WINDOW_MS,
  hasOpenMakeup,
  isClubCancellation,
  statusTitle,
  trainingKey,
  type PlayerSchedule,
  type Status,
  type Training,
} from '../../lib/schedule';
import { pendingKey, schedule, staleSince } from '../../state/cabinet';
import { useWeekSwipe } from '../../ui/gestures';
import { Icon } from '../../ui/icons';
import { openCalendar } from '../../ui/pickers';
import { Page } from '../../ui/shell';
import { openCheckout } from './PaymentScreens';
import { openTraining } from './TrainingSheet';

/**
 * «Расписание», as the app's `HomeView`: the trainings as a strip of days across months, the chosen one in clay,
 * and under it a panel saying what is new about it: how soon, what happened, where, and what can be done.
 */
export function ScheduleScreen() {
  const now = useNow(60000);
  const s = schedule.value;
  const trainings = s.carousel(now);
  const next = trainings.find((t) => t.startsAt > now && s.status(t) === null);
  // The chosen day, and which training on it when there are two; nothing chosen means the next training's day.
  const [pick, setPick] = useState<{ day: number; key?: string } | null>(null);
  const [direction, setDirection] = useState<'next' | 'prev' | null>(null);
  const fallback = next ?? trainings[trainings.length - 1];
  const day = pick?.day ?? startOfDay(fallback?.startsAt ?? now);
  const onDay = trainings.filter((t) => startOfDay(t.startsAt) === day);
  const current = onDay.find((t) => trainingKey(t) === pick?.key) ?? onDay[0];
  const start = mondayOf(day);

  // A training moved to another day leaves its day: the choice follows it to the new one.
  useEffect(() => {
    if (!pick?.key || trainings.some((t) => trainingKey(t) === pick.key)) return;
    const moved = trainings.find((t) => t.sourceId === pick.key || pick.key?.startsWith(`${t.sourceId}`));
    if (moved) setPick({ day: startOfDay(moved.startsAt), key: trainingKey(moved) });
  }, [pick, trainings]);

  const go = (to: number, key?: string) => {
    const week = mondayOf(to);
    if (week !== start) setDirection(week > start ? 'next' : 'prev');
    setPick({ day: startOfDay(to), key });
  };
  const goTraining = (t: Training) => go(t.startsAt, trainingKey(t));
  // A week's arrows land on its first training, or on the same weekday when it has none.
  const shiftWeek = (by: number) => {
    const from = addDays(start, 7 * by);
    const first = trainings.find((t) => t.startsAt >= from && t.startsAt < addDays(from, 7));
    if (first) goTraining(first);
    else go(addDays(from, parts(day).weekday - 1));
  };
  // «Сегодня»: this week, on the next training when it is in it, else on today.
  const today = startOfDay(now);
  const goToday = () => (next && mondayOf(next.startsAt) === mondayOf(today) ? goTraining(next) : go(today));
  const atToday = start === mondayOf(today) && (day === today || (!!next && day === startOfDay(next.startsAt)));
  const stale = staleSince.value;

  return (
    <Page title="Расписание" wall="schedule">
      {stale !== null && (
        <p class="glass-note" role="status">
          <Icon name="offline" />
          Нет связи · расписание на {daysBetween(stale, Date.now()) === 0 ? time(stale) : `${dayMonthDigits(stale)}, ${time(stale)}`}
        </p>
      )}
      {trainings.length === 0 ? (
        <div class="plate plate--pad empty-plate">
          <h2>Нет предстоящих тренировок</h2>
        </div>
      ) : (
        <>
          <div class="weekbar">
            <button
              type="button"
              class="capsule weekbar__range"
              aria-haspopup="dialog"
              onClick={(e) =>
                openCalendar(e.currentTarget, day, (d) => {
                  const t = trainings.find((x) => startOfDay(x.startsAt) === d);
                  if (t) goTraining(t);
                  else go(d);
                }, true)
              }
            >
              <span class="sr-only">{`Неделя ${weekRange(start)}, выбрать дату`}</span>
              <span key={start} class="fade-in" aria-hidden="true">
                <span class="weekbar__long">{weekRange(start)}</span>
                <span class="weekbar__short">{weekRangeShort(start)}</span>
              </span>
              <Icon name="chevronDown" />
            </button>
            <span class="weekbar__space" />
            {!atToday && (
              <button type="button" class="capsule weekbar__today" onClick={goToday}>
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
          <PlayerWeek start={start} day={day} trainings={trainings} schedule={s} next={next} now={now} direction={direction} onPick={go} onWeek={shiftWeek} />
          {current ? (
            <SessionPanel
              key={trainingKey(current)}
              training={current}
              schedule={s}
              isNext={current === next}
              now={now}
              onSwipe={(step) => {
                const target = trainings[trainings.indexOf(current) + step];
                if (target) goTraining(target);
              }}
            />
          ) : (
            // The nearest one the player comes to: not one called off (the 16th, cancelled, was offered on the 15th).
            <FreeDay key={day} day={day} upcoming={trainings.find((t) => t.startsAt >= day && s.status(t) === null) ?? null} onShow={goTraining} />
          )}
        </>
      )}
    </Page>
  );
}

const mondayOf = (at: number) => addDays(startOfDay(at), 1 - parts(at).weekday);

/** A day with no training of the player's: says so, and offers the nearest one after it. */
function FreeDay({ day, upcoming, onShow }: { day: number; upcoming: Training | null; onShow: (t: Training) => void }) {
  return (
    <section class="plate session session--free appear" aria-label="Выбранный день">
      <div class="session__when">
        <p class="session__title">{capitalize(weekdayLong(day))}, {dayMonth(day)}</p>
        <p class="session__free">Тренировок нет</p>
      </div>
      {upcoming ? (
        <button type="button" class="btn btn--glass btn--block" onClick={() => onShow(upcoming)}>
          Ближайшая · {weekdayShort(upcoming.startsAt)}, {dayMonth(upcoming.startsAt)}, {time(upcoming.startsAt)}
        </button>
      ) : (
        <p class="session__text">Новых тренировок пока нет.</p>
      )}
    </section>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const WEEKDAYS_LONG = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const weekdayLong = (at: number) => WEEKDAYS_LONG[parts(at).weekday - 1];


// MARK: The week

/**
 * The week as the club's schedule shows it: seven days, the player's trainings marked with their time, the chosen
 * day under a clay plaque that slides to the next choice; a new week slides in from the side it comes from.
 */
function PlayerWeek({
  start,
  day,
  trainings,
  schedule: s,
  next,
  now,
  direction,
  onPick,
  onWeek,
}: {
  start: number;
  day: number;
  trainings: Training[];
  schedule: PlayerSchedule;
  next?: Training;
  now: number;
  direction: 'next' | 'prev' | null;
  onPick: (day: number, key?: string) => void;
  onWeek: (by: number) => void;
}) {
  const index = Math.round((day - start) / 86400000);
  const today = startOfDay(now);
  const swipe = useWeekSwipe(onWeek);
  const onKey = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    onPick(addDays(day, by));
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.week__day.is-chosen')?.focus());
  };
  return (
    <div ref={swipe.strip} class="week week--player" role="tablist" aria-label="Дни недели" onKeyDown={onKey} {...swipe.handlers}>
      <div ref={swipe.days} key={start} class={`week__days${direction ? ` is-${direction}` : ''}`}>
        <span class="week__plaque" style={{ '--i': index } as Record<string, number>} aria-hidden="true" />
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(start, i);
          const t = trainings.find((x) => startOfDay(x.startsAt) === date);
          const status = t ? s.status(t) : null;
          const isPast = !!t && t.startsAt <= now;
          const calledOff = !!t && !!status && (!isPast || !hasOpenMakeup(status));
          const warns = calledOff && !!status && status.kind !== 'makeupBooked' && !hasOpenMakeup(status);
          const chosen = date === day;
          const mark = t ? cardMark(t, status, t === next, isPast) : null;
          return (
            <button
              key={date}
              type="button"
              role="tab"
              aria-selected={chosen}
              tabIndex={chosen ? 0 : -1}
              class={`week__day${chosen ? ' is-chosen' : ''}${date === today ? ' is-today' : ''}${t ? ' has-training' : ''}${calledOff ? ' is-off' : ''}${date < today && !chosen ? ' is-past' : ''}${t && pendingKey.value === t.sourceId ? ' is-busy' : ''}`}
              onClick={() => onPick(date, t ? trainingKey(t) : undefined)}
            >
              {/* The name is the whole day in words; «Пн 7 19:00» on screen is its short form (and a voice command
                  such as «7» still finds it in the name). */}
              <span class="sr-only">{`${capitalize(weekdayLong(date))}, ${dayMonth(date)}${t ? `, тренировка в ${time(t.startsAt)}` : ', тренировок нет'}${mark ? `, ${mark}` : ''}`}</span>
              <span class="week__weekday" aria-hidden="true">{['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][i]}</span>
              <span class="week__date" aria-hidden="true">{parts(date).day}</span>
              <span class="week__time" aria-hidden="true">{t ? time(t.startsAt) : null}</span>
              <i class={t ? (warns ? 'is-busy is-warn' : t === next ? 'is-busy is-next' : 'is-busy') : undefined} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function cardMark(training: Training, status: Status | null, isNext: boolean, isPast: boolean): string | null {
  if (isNext) return 'следующая';
  if (status) {
    if (isClubCancellation(status)) return 'отменена';
    if (status.kind === 'late') return isPast ? 'списано' : 'не приду';
    return isPast ? 'пропуск' : 'не приду';
  }
  if (isPast) return 'была';
  if (training.replaces !== undefined) return training.isMakeup ? 'отработка' : 'замена';
  return null;
}

// MARK: The panel

function daysTitle(startsAt: number, now: number): string {
  const days = daysBetween(now, startsAt);
  if (days === 0) return 'Сегодня';
  if (days === 1) return 'Завтра';
  return `Через ${count(days, DAYS)}`;
}

/** What the chosen training is about. Every change goes through the training's sheet, which keeps the rules. */
function SessionPanel({
  training,
  schedule: s,
  isNext,
  now,
  onSwipe,
}: {
  training: Training;
  schedule: PlayerSchedule;
  isNext: boolean;
  now: number;
  onSwipe: (step: number) => void;
}) {
  const status = s.status(training);
  const upcoming = training.startsAt > now;
  const options = optionCount(s, training, status, now);
  const unpaid = upcoming && status === null && !s.isPaid(training);
  const expired = !!status && hasOpenMakeup(status) && s.makeupDeadline(training.startsAt) <= now;
  const title = status
    ? expired
      ? 'Срок отработки истёк'
      : upcoming || !hasOpenMakeup(status)
        ? statusTitle(status)
        : 'Пропуск'
    : upcoming
      ? daysTitle(training.startsAt, now)
      : 'Тренировка прошла';
  const titleClass = status && !hasOpenMakeup(status) && upcoming ? 'is-warn' : isNext ? 'is-next' : '';
  const struck = !!status && !hasOpenMakeup(status) && upcoming;
  const text = panelText(training, status, upcoming);
  const busy = pendingKey.value === training.sourceId;

  const swipe = useRef<{ x: number; y: number } | null>(null);

  return (
    <section
      class={`plate session appear${busy ? ' is-busy' : ''}`}
      aria-label="Выбранная тренировка"
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') swipe.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const start = swipe.current;
        swipe.current = null;
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) onSwipe(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => (swipe.current = null)}
    >
      <div class="session__when">
        <p class={`session__title ${titleClass}`}>{title}</p>
        <p class="session__time">
          <span class={`session__clock${struck ? ' is-struck' : ''}`}>{time(training.startsAt)}</span>
          <span class="session__day">
            {weekdayShort(training.startsAt)}, {dayMonth(training.startsAt)}
          </span>
        </p>
      </div>
      {training.clubCancelled && training.cancelNote && isClubCancellation(status) && (
        <p class="session__note">
          <Icon name="chat" />
          <span>{training.cancelNote}</span>
        </p>
      )}
      {text && <p class="session__text">{text}</p>}
      {upcoming && status === null && (
        <>
          <CourtRow court={training.court} />
          {unpaid ? (
            <div class="unpaid">
              <p class="unpaid__title">
                <Icon name="card" />
                Не оплачено
              </p>
              <p>Оплатите абонемент на {monthName(monthStart(training.replaces ?? training.startsAt))}, чтобы тренировка осталась за&nbsp;вами.</p>
            </div>
          ) : (
            <Countdown startsAt={training.startsAt} />
          )}
        </>
      )}
      {unpaid ? (
        <button type="button" class="btn btn--clay btn--block" onClick={() => void openCheckout()}>
          Оплатить абонемент
        </button>
      ) : upcoming || options > 0 || hasOpenMakeup(status) ? (
        <button
          type="button"
          class={`btn btn--glass btn--block${status === null && options === 0 ? ' btn--danger' : ''}`}
          disabled={busy}
          onClick={() => openTraining(training, status === null && options === 0)}
        >
          {options > 0 ? `Выбрать время · ${options} ${plural(options, ['вариант', 'варианта', 'вариантов'])}` : status === null ? 'Отменить запись' : 'Подробнее'}
        </button>
      ) : null}
    </section>
  );
}

function optionCount(s: PlayerSchedule, t: Training, status: Status | null, now: number): number {
  if (!status) return 0;
  if (status.kind === 'withMakeup') return s.makeupOptions(t, now).length;
  if (status.kind === 'clubReplacement') return status.dates.filter((d) => d > now).length;
  return 0;
}

function panelText(t: Training, status: Status | null, upcoming: boolean): string | null {
  if (!status) {
    if (t.replaces === undefined) return null;
    return `${t.isMakeup ? 'Отработка' : 'Замена'} за ${dayMonth(t.replaces)}`;
  }
  switch (status.kind) {
    case 'withMakeup':
    case 'makeupDeclined':
      return upcoming
        ? 'Занятие сохранено для отработки. Передумаете — запись можно вернуть, пока место свободно.'
        : 'Занятие сохранено для отработки.';
    case 'makeupBooked':
      return `Вы записаны на ${trainingDate(status.date)}.`;
    case 'late':
      return upcoming ? 'Занятие списано из абонемента. Запись можно вернуть, пока место свободно.' : 'Занятие списано из абонемента.';
    case 'clubReplacement':
      return 'Клуб предложил другое время.';
    case 'clubReplacementAccepted':
      return `Замена в расписании: ${trainingDate(status.date)}.`;
    case 'clubReplacementDeclined':
      return 'Ни одна дата не подошла. Выберите другое время с администратором.';
    case 'clubAwaiting':
      return 'Администратор предложит новую дату.';
  }
}

/** The court, its address as the club wrote it, and «Маршрут» to it in the maps. */
export function CourtRow({ court }: { court: Court }) {
  return (
    <div class="court">
      <div class="court__text">
        <p class="court__name">{court.name}</p>
        {court.address && <p class="court__address">{court.address}</p>}
      </div>
      {court.address && (
        <a
          class="btn btn--glass btn--sm"
          href={`https://yandex.ru/maps/?text=${encodeURIComponent(court.address)}`}
          target="_blank"
          rel="noopener"
          aria-label={`Маршрут: ${court.name}`}
        >
          <Icon name="route" />
          <span>Маршрут</span>
        </a>
      )}
    </div>
  );
}

// MARK: The countdown

/**
 * How long the training can still be called off with a make-up: a running count to a day before it, and a bar
 * that drains over the last week. Under a day the count turns warm; past it, the rule that applies now.
 */
function Countdown({ startsAt }: { startsAt: number }) {
  const now = useNow(1000);
  const deadline = startsAt - CANCEL_WINDOW_MS;
  const left = Math.max(0, deadline - now);
  const urgent = left < CANCEL_WINDOW_MS;
  const total = Math.floor(left / 1000);
  const units: [string, string][] = [];
  const days = Math.floor(total / 86400);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) units.push([String(days), 'д']);
  units.push([pad(Math.floor(total / 3600) % 24), 'ч'], [pad(Math.floor(total / 60) % 60), 'мин'], [pad(total % 60), 'с']);
  const share = Math.min(1, left / (7 * CANCEL_WINDOW_MS));
  return (
    <div
      class={`countdown${urgent ? ' is-urgent' : ''}`}
      role="timer"
      aria-label={left > 0 ? `Отменить с отработкой можно до ${trainingDate(deadline)}` : 'Отмена со списанием'}
    >
      <div class="countdown__head" aria-hidden="true">
        <span>{left > 0 ? 'Отменить с отработкой' : 'Отмена со списанием'}</span>
        <span class="tabular">
          до {dayMonthDigits(deadline)}, {time(deadline)}
        </span>
      </div>
      {left > 0 && (
        <>
          <p class="countdown__value" aria-hidden="true">
            {units.map(([value, unit], i) => (
              <span key={unit} class={i === units.length - 1 ? 'is-last' : undefined}>
                <b>
                  {/* Each digit rolls in from below when it changes, as on a split-flap board; the others stay put. */}
                  {value.split('').map((digit, j) => (
                    <span key={j} class="digit">
                      <span key={digit} class="digit__in">
                        {digit}
                      </span>
                    </span>
                  ))}
                </b>
                <small>{unit}</small>
              </span>
            ))}
          </p>
          <div class="countdown__bar" aria-hidden="true">
            <i style={{ transform: `scaleX(${share})` }} />
          </div>
        </>
      )}
      <p class="countdown__foot" aria-hidden="true">
        {left <= 0
          ? 'Если отмените — занятие спишется из абонемента'
          : urgent
            ? 'Ещё можно отменить и сохранить занятие'
            : 'Занятие останется в абонементе для отработки'}
      </p>
    </div>
  );
}
