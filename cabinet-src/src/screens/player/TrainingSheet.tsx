import { signal } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import { useNow } from '../../lib/hooks';
import { navigate } from '../../lib/router';
import { dayMonth, time, trainingDate, weekdayLong } from '../../lib/moscow';
import {
  CANCEL_WINDOW_MS,
  hasOpenMakeup,
  isClubCancellation,
  playerCancellation,
  statusTitle,
  trainingKey,
  type Status,
  type Training,
} from '../../lib/schedule';
import {
  bookMakeup,
  cancelBooking,
  cancelTraining,
  chooseReplacement,
  declineMakeup,
  pendingKey,
  restoreSession,
  schedule,
} from '../../state/cabinet';
import { playerChat } from '../../state/chat';
import { Icon } from '../../ui/icons';
import { Button } from '../../ui/kit';
import { Sheet, toast, useSheet } from '../../ui/overlays';
import { CourtRow } from './ScheduleScreen';

/**
 * A training's card, as the app's `TrainingDetails`: the day, where, what happened to it, and every change the
 * player can make — calling it off (with the 24-hour rule said before the yes), coming back to it, picking a date
 * for a make-up or the club's replacement, or writing to the club.
 */

interface Request {
  key: string;
  source: string;
  /** Opened by «Отменить запись»: the card opens on the question. */
  cancel: boolean;
}

const request = signal<Request | null>(null);

export function openTraining(training: Training, cancel = false): void {
  request.value = { key: trainingKey(training), source: training.sourceId, cancel };
}

/** Writes to the club about a training: the chat opens with the training as its topic. */
export function writeAboutTraining(training: Training): void {
  const chat = playerChat.value;
  if (chat) chat.draftTopic.value = { kind: 'training', detail: trainingDate(training.startsAt) };
  request.value = null;
  navigate('chat/support');
}

export function TrainingHost() {
  const current = request.value;
  if (!current) return null;
  const all = schedule.value.withBookings;
  // After a change the training may have moved: the card follows it by its own session.
  const training = all.find((t) => trainingKey(t) === current.key) ?? all.find((t) => t.sourceId === current.source && !t.bookedId);
  if (!training) return null;
  return <TrainingSheet key={current.key} training={training} startsCancelling={current.cancel} onClose={() => (request.value = null)} />;
}

function TrainingSheet({ training, startsCancelling, onClose }: { training: Training; startsCancelling: boolean; onClose: () => void }) {
  const now = useNow(30000);
  const s = schedule.value;
  const status = s.status(training);
  // A booked make-up or replacement shows as a training of its own on its new day; it can be called off too.
  const booking = training.bookedId !== undefined;
  const [offer, setOffer] = useState<'withMakeup' | 'late' | null>(() =>
    startsCancelling && !status && !isClubCancellation(status) ? playerCancellation(training.startsAt, Date.now()) : null,
  );
  const [conditionsChanged, setConditionsChanged] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The second tap of a double tap on «Отменить запись» must not answer the question that the first one asked: a
  // confirmation counts from 250 ms after the tap that brought it (a double tap's second tap comes sooner; a person
  // who reads the new button and means it, later), and not while the sheet is still sliding in under the finger
  // (see `guarded`). Nothing waits on a clock beyond that: with reduced motion the sheet is there at once, and so is
  // the button.
  const readyAt = useRef(Date.now() + (startsCancelling ? 250 : 0));

  const busy = pendingKey.value === training.sourceId;
  const pending = status === null ? offer : null;
  const isMakeup = hasOpenMakeup(status);
  const deadline = isMakeup ? s.makeupDeadline(training.startsAt) : 0;
  const makeupExpired = isMakeup && deadline <= now;
  const options = status?.kind === 'withMakeup' ? s.makeupOptions(training, now) : status?.kind === 'clubReplacement' ? status.dates : [];
  const waitsForPlace = status?.kind === 'withMakeup' && options.length === 0;
  const compact = isClubCancellation(status) || isMakeup || options.length > 0 || status?.kind === 'clubReplacementDeclined';
  const available = playerCancellation(training.startsAt, now);
  const canRestore =
    !booking &&
    training.replaces === undefined &&
    !training.clubCancelled &&
    training.startsAt > now &&
    (status?.kind === 'withMakeup' || status?.kind === 'makeupDeclined' || status?.kind === 'late');
  const contactInFooter =
    options.length === 0 && ((isMakeup && !makeupExpired) || status?.kind === 'clubReplacementDeclined' || status?.kind === 'clubAwaiting');
  const asking = pending !== null || declining;

  const run = async (work: () => Promise<string | null>, after?: () => void) => {
    setError(null);
    const problem = await work();
    if (problem) setError(problem);
    else after?.();
  };

  const canAccept = (date: number) =>
    isMakeup ? s.makeupOptions(training, Date.now()).includes(date) : date > Date.now() && !s.withBookings.some((t) => t.startsAt === date);

  const leading =
    pending && startsCancelling ? (
      <CloseButton label="Не отменять" onClick={onClose} />
    ) : asking ? (
      <button
        type="button"
        class="icon-btn icon-btn--sm"
        aria-label="Назад к тренировке"
        onClick={() => {
          setOffer(null);
          setDeclining(false);
        }}
      >
        <Icon name="chevronLeft" />
      </button>
    ) : !contactInFooter ? (
      <button type="button" class="icon-btn icon-btn--sm" aria-label="Написать в поддержку" title="Написать в поддержку" onClick={() => writeAboutTraining(training)}>
        <Icon name="chat" />
      </button>
    ) : null;

  return (
    <Sheet
      title="Тренировка"
      onClose={onClose}
      leading={leading}
      trailing={asking ? <span /> : undefined}
      footer={
        <Footer
          training={training}
          status={status}
          busy={busy}
          options={options}
          picked={picked}
          declining={declining}
          pending={pending}
          available={available}
          booking={booking}
          contactInFooter={contactInFooter}
          canRestore={canRestore && !declining}
          readyAt={readyAt}
          onRequestCancel={() => {
            readyAt.current = Date.now() + 250;
            setOffer(available);
            setConditionsChanged(available === null);
          }}
          onConfirmCancel={() =>
            void run(async () => {
              if (playerCancellation(training.startsAt, Date.now()) !== pending) {
                setConditionsChanged(true);
                setOffer(null);
                return null;
              }
              const problem = await (booking ? cancelBooking(training) : cancelTraining(training));
              setOffer(null);
              if (!problem) toast(pending === 'withMakeup' ? 'Запись отменена. Занятие сохранено для отработки' : 'Запись отменена');
              if (!problem && booking) onClose();
              return problem;
            })
          }
          onRestore={() =>
            void run(
              () => restoreSession(training),
              () => toast('Вы снова записаны'),
            )
          }
          onBook={() => {
            if (picked === null) return;
            if (!canAccept(picked)) {
              setPicked(null);
              setUnavailable(true);
              return;
            }
            const slot = s.slotId(training, picked);
            if (!slot) return;
            void run(
              () => (isMakeup ? bookMakeup(training, slot) : chooseReplacement(training, slot)),
              () => {
                toast(isMakeup ? `Отработка: ${trainingDate(picked)}` : `Замена: ${trainingDate(picked)}`);
                onClose();
              },
            );
          }}
          onDecline={() => {
            readyAt.current = Date.now() + 250;
            setDeclining(true);
          }}
          onConfirmDecline={() =>
            void run(
              () => (status?.kind === 'withMakeup' ? declineMakeup(training) : chooseReplacement(training, null, false)),
              () => setDeclining(false),
            )
          }
          onWrite={() => writeAboutTraining(training)}
        />
      }
    >
      <div class="training">
        <header class="training__date">
          <h3>{dayMonth(training.startsAt)}</h3>
          <p>
            <b>
              {weekdayLong(training.startsAt)} · {time(training.startsAt)}
            </b>
            {compact && <span> · {training.court.name}</span>}
          </p>
          {training.replaces !== undefined && (
            <p class="training__booking">
              {training.isMakeup ? 'Отработка' : 'Замена'} за {dayMonth(training.replaces)}
            </p>
          )}
        </header>
        <div class="training__body" key={pending ? 'ask' : 'details'}>
          {pending ? (
            <div class="ask fade">
              <h4>{pending === 'withMakeup' ? 'Занятие сохраним для отработки' : 'Занятие спишется из абонемента'}</h4>
              <p>{pending === 'withMakeup' ? 'После отмены можно выбрать время отработки в расписании.' : 'До начала меньше суток. Отработки не будет.'}</p>
            </div>
          ) : (
            <div class="fade">
              {!compact && (
                <div class="training__court">
                  <CourtRow court={training.court} />
                </div>
              )}
              {status ? (
                <StatusDetails
                  training={training}
                  status={status}
                  expired={makeupExpired}
                  waitsForPlace={waitsForPlace}
                  deadline={deadline}
                  declining={declining}
                  options={options}
                  picked={picked}
                  unavailable={unavailable}
                  canAccept={canAccept}
                  onPick={(date) => {
                    setPicked(date);
                    setUnavailable(false);
                  }}
                />
              ) : available ? (
                (available === 'withMakeup' || conditionsChanged) && (
                  <p class="training__hint">
                    {available === 'withMakeup'
                      ? `Отмена с отработкой до ${dayMonth(training.startsAt - CANCEL_WINDOW_MS)}, ${time(training.startsAt - CANCEL_WINDOW_MS)}.`
                      : 'Срок отмены с отработкой истёк.'}
                  </p>
                )
              ) : (
                conditionsChanged && <p class="training__hint">Тренировка уже началась.</p>
              )}
            </div>
          )}
          {error && (
            <p class="notice notice--error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" class="icon-btn icon-btn--sm" aria-label={label} title={label} onClick={onClick}>
      <Icon name="close" />
    </button>
  );
}

function StatusDetails({
  training,
  status,
  expired,
  waitsForPlace,
  deadline,
  declining,
  options,
  picked,
  unavailable,
  canAccept,
  onPick,
}: {
  training: Training;
  status: Status;
  expired: boolean;
  waitsForPlace: boolean;
  deadline: number;
  declining: boolean;
  options: number[];
  picked: number | null;
  unavailable: boolean;
  canAccept: (date: number) => boolean;
  onPick: (date: number) => void;
}) {
  const isMakeup = hasOpenMakeup(status);
  return (
    <div class="status">
      <h4 class={!hasOpenMakeup(status) ? 'is-warn' : undefined}>{expired ? 'Срок отработки истёк' : waitsForPlace ? 'Ждём свободное место' : statusTitle(status)}</h4>
      {isClubCancellation(status) && training.cancelNote && (
        <p class="session__note">
          <Icon name="chat" />
          <span>{training.cancelNote}</span>
        </p>
      )}
      {isMakeup && !expired && !declining && <p>До {dayMonth(deadline - 86400000)} включительно</p>}
      {declining ? (
        <p>Попросите поддержку подобрать другое время.</p>
      ) : options.length > 0 ? (
        <div class="options" role="radiogroup" aria-label={isMakeup ? 'Даты отработки' : 'Даты замены'}>
          <p>{isMakeup ? 'Даты отработки' : 'Даты замены'}</p>
          {[...options]
            .sort((a, b) => a - b)
            .map((date) => {
              const free = canAccept(date);
              const on = picked === date;
              return (
                <button key={date} type="button" role="radio" aria-checked={on} class={`option${on ? ' is-on' : ''}`} disabled={!free} onClick={() => onPick(date)}>
                  <span class={`check${on ? ' is-on' : ''}`} aria-hidden="true">
                    <Icon name="check" />
                  </span>
                  <span class="option__day">{dayMonth(date)}</span>
                  <span class="option__time tabular">{free ? time(date) : 'Мест нет'}</span>
                </button>
              );
            })}
          {unavailable && (
            <p class="notice notice--error" role="alert">
              Это время уже недоступно. Выберите другое.
            </p>
          )}
        </div>
      ) : (
        !expired && <p>{statusMessage(status)}</p>
      )}
    </div>
  );
}

function statusMessage(status: Status): string {
  switch (status.kind) {
    case 'withMakeup':
      return 'Дата появится здесь.';
    case 'makeupBooked':
      return `Вы записаны на ${trainingDate(status.date)}.`;
    case 'makeupDeclined':
    case 'clubReplacementDeclined':
      return 'Ни одна дата не подошла. Выберите другое время с администратором.';
    case 'late':
      return 'Занятие списано из абонемента.';
    case 'clubReplacement':
      return 'Предложена замена.';
    case 'clubReplacementAccepted':
      return `Замена в расписании. ${trainingDate(status.date).replace(/^./, (c) => c.toUpperCase())}.`;
    case 'clubAwaiting':
      return 'Администратор предложит новую дату.';
  }
}

function Footer(props: {
  training: Training;
  status: Status | null;
  busy: boolean;
  options: number[];
  picked: number | null;
  declining: boolean;
  pending: 'withMakeup' | 'late' | null;
  available: 'withMakeup' | 'late' | null;
  booking: boolean;
  contactInFooter: boolean;
  canRestore: boolean;
  readyAt: { current: number };
  onRequestCancel: () => void;
  onConfirmCancel: () => void;
  onRestore: () => void;
  onBook: () => void;
  onDecline: () => void;
  onConfirmDecline: () => void;
  onWrite: () => void;
}) {
  const { status, busy, options, picked, declining, pending, available, contactInFooter, canRestore, readyAt } = props;
  const sheet = useSheet();
  const guarded = (action: () => void) => (event: MouseEvent) => {
    if (Date.now() < readyAt.current) return;
    // A button still moving with the sheet's entrance is not where the person aimed.
    const sheetEl = (event.currentTarget as HTMLElement | null)?.closest('.sheet');
    if (sheetEl?.getAnimations?.().some((a) => a.playState === 'running' && (a as CSSAnimation).animationName !== undefined && /sheet-up|pop-in/.test((a as CSSAnimation).animationName))) return;
    action();
  };
  let main = null;
  if (declining) {
    main = (
      <Button kind="danger" block busy={busy} onClick={guarded(props.onConfirmDecline)}>
        Подтвердить
      </Button>
    );
  } else if (options.length > 0) {
    main = (
      <>
        <Button block busy={busy} disabled={picked === null} onClick={props.onBook}>
          Подтвердить запись
        </Button>
        <button type="button" class="btn btn--plain btn--block" onClick={props.onDecline}>
          Время не подходит
        </button>
      </>
    );
  } else if (contactInFooter) {
    main = (
      <Button kind="glass" block icon="chat" onClick={props.onWrite}>
        Написать в поддержку
      </Button>
    );
  } else if (status === null && (available !== null || pending !== null)) {
    main = (
      <Button kind="danger" block busy={busy} onClick={pending ? guarded(props.onConfirmCancel) : props.onRequestCancel}>
        <span class="swap" key={pending ? 'confirm' : 'ask'}>
          {pending ? 'Подтвердить отмену' : 'Отменить запись'}
        </span>
      </Button>
    );
  } else if (status === null) {
    main = (
      <Button kind="glass" block onClick={sheet.dismiss}>
        Закрыть
      </Button>
    );
  }
  return (
    <>
      {main}
      {canRestore && (
        <button type="button" class="btn btn--plain btn--block" disabled={busy} onClick={props.onRestore}>
          <Icon name="restore" />
          <span>Вернуть запись</span>
        </button>
      )}
    </>
  );
}
