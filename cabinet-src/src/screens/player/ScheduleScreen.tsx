import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { count, DAYS } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import type { Court } from '../../lib/models';
import { dayMonth, dayMonthDigits, daysBetween, monthName, monthStart, monthTitle, parts, time, trainingDate, weekdayShort } from '../../lib/moscow';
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
import { Icon } from '../../ui/icons';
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
  const [selected, setSelected] = useState<string | null>(null);
  const current =
    trainings.find((t) => trainingKey(t) === selected) ??
    trainings.find((t) => t.sourceId === selected) ??
    next ??
    trainings[trainings.length - 1];

  // A training moved to another day leaves the strip: the strip follows it to its new day, or the nearest one.
  useEffect(() => {
    if (!selected || trainings.some((t) => trainingKey(t) === selected)) return;
    const moved = trainings.find((t) => t.sourceId === selected);
    if (moved) setSelected(trainingKey(moved));
  }, [selected, trainings]);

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
          <div class="strip-head">
            <h2 class="strip-head__month" aria-live="polite">
              {monthLabel(current?.startsAt ?? now, now)}
            </h2>
            {!next ? (
              <span class="strip-head__note">Новых тренировок пока нет</span>
            ) : current && current.startsAt <= now ? (
              <button type="button" class="link strip-head__back" onClick={() => setSelected(trainingKey(next))}>
                К ближайшей
              </button>
            ) : null}
          </div>
          <Strip trainings={trainings} schedule={s} next={next} current={current} now={now} onSelect={(t) => setSelected(trainingKey(t))} />
          {current && (
            <SessionPanel
              key={trainingKey(current)}
              training={current}
              schedule={s}
              isNext={current === next}
              now={now}
              onSwipe={(step) => {
                const index = trainings.indexOf(current) + step;
                if (index >= 0 && index < trainings.length) setSelected(trainingKey(trainings[index]));
              }}
            />
          )}
        </>
      )}
    </Page>
  );
}

/** «Декабрь», with the year only when it is not this one. */
function monthLabel(at: number, now: number): string {
  return parts(at).year === parts(now).year ? monthTitle(at) : `${monthTitle(at)} ${parts(at).year}`;
}

// MARK: The strip

function Strip({
  trainings,
  schedule: s,
  next,
  current,
  now,
  onSelect,
}: {
  trainings: Training[];
  schedule: PlayerSchedule;
  next?: Training;
  current?: Training;
  now: number;
  onSelect: (t: Training) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const currentKey = current ? trainingKey(current) : null;

  // The chosen day stands first, from the left edge, as the club's week: the days before it a swipe away.
  useLayoutEffect(() => {
    const strip = ref.current;
    const card = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!strip || !card) return;
    const left = card.offsetLeft - parseFloat(getComputedStyle(strip).paddingLeft);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left, behavior: first.current || reduced ? 'auto' : 'smooth' });
    first.current = false;
  }, [currentKey]);

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const index = trainings.findIndex((t) => trainingKey(t) === currentKey);
    const target = trainings[index + (event.key === 'ArrowRight' ? 1 : -1)];
    if (!target) return;
    event.preventDefault();
    onSelect(target);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus());
  };

  return (
    <div class="strip" ref={ref} role="listbox" aria-label="Тренировки" aria-orientation="horizontal" onKeyDown={onKey}>
      {trainings.map((t) => {
        const key = trainingKey(t);
        const isSelected = key === currentKey;
        return (
          <DayCard
            key={key}
            training={t}
            status={s.status(t)}
            isNext={t === next}
            isPast={t.startsAt <= now}
            isSelected={isSelected}
            busy={pendingKey.value === t.sourceId}
            onClick={() => {
              // As in the app: a day comes first on the strip and opens with the same tap.
              if (!isSelected) onSelect(t);
              openTraining(t);
            }}
          />
        );
      })}
    </div>
  );
}

function DayCard({
  training,
  status,
  isNext,
  isPast,
  isSelected,
  busy,
  onClick,
}: {
  training: Training;
  status: Status | null;
  isNext: boolean;
  isPast: boolean;
  isSelected: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  const calledOff = !!status && (!isPast || !hasOpenMakeup(status));
  // Red only for what the player did not choose or loses: the club's cancellations and a late one.
  const warns = calledOff && !!status && status.kind !== 'makeupBooked' && !hasOpenMakeup(status);
  const p = parts(training.startsAt);
  const mark = cardMark(training, status, isNext, isPast);
  return (
    <button
      type="button"
      role="option"
      class={`day${isSelected ? ' is-selected' : ''}${calledOff ? ' is-off' : ''}${isPast && !isSelected ? ' is-past' : ''}${busy ? ' is-busy' : ''}`}
      aria-selected={isSelected}
      aria-current={isSelected ? 'true' : undefined}
      tabIndex={isSelected ? 0 : -1}
      aria-label={`${trainingDate(training.startsAt)}${mark ? `, ${mark}` : ''}`}
      onClick={onClick}
    >
      <span class="day__weekday">{weekdayShort(training.startsAt)}</span>
      <span class="day__date">{p.day}</span>
      <span class="day__time">{time(training.startsAt)}</span>
      <span class={`day__dot${warns ? ' is-warn' : isNext ? ' is-next' : ''}`} aria-hidden="true" />
    </button>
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
          {options > 0 ? `Выбрать время · ${options === 1 ? '1 вариант' : `${options} варианта`}` : status === null ? 'Отменить запись' : 'Подробнее'}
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
                <b>{value}</b>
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
