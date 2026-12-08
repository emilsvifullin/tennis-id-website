import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isBlankPhone, telLink } from '../../lib/format';
import { fullName, type AdminPlayerGroup, type AdminSession, type Roster, type RosterPerson } from '../../lib/models';
import { dayMonth, ms, time } from '../../lib/moscow';
import { navigate } from '../../lib/router';
import {
  bookMakeup,
  cancelSession,
  offerMakeups,
  playerDetail,
  players as playerList,
  restoreSession,
  roster as loadRoster,
  sessions as nearSessions,
  setAbsence,
  valueOf,
} from '../../state/admin';
import { Icon } from '../../ui/icons';
import { Avatar, Button, Skeleton, Spinner } from '../../ui/kit';
import { alertBox, openMenu, Sheet, toast, useSheet, type MenuItem } from '../../ui/overlays';
import { CourtRow } from '../player/ScheduleScreen';
import { Check, capitalized, day as dayText, groupColor, statusText, weekday } from './parts';

/**
 * A training from the club's side, as the app's `AdminSessionView`: the date large, the group and the court with
 * its route, who comes and who does not, what the club does about each person, and calling it off or back.
 */

interface Opened {
  session: AdminSession;
  /** The weeks after it, for replacements and make-ups; the schedule's three weeks when not given. */
  all: AdminSession[] | null;
  /** The player whose card it was opened from: their line does not offer the card again. */
  fromPlayer?: string;
  /** The card's new look as the sheet closes, before the server answers; and again after, for the truth. */
  onChange: (changed: AdminSession) => void;
  onSettled?: () => void;
}

const opened = signal<Opened | null>(null);

export function openSession(session: AdminSession, all: AdminSession[] | null, onChange: (changed: AdminSession) => void, fromPlayer?: string, onSettled?: () => void): void {
  opened.value = { session, all, onChange, fromPlayer, onSettled };
}

export function SessionHost() {
  const current = opened.value;
  if (!current) return null;
  return <SessionSheet key={current.session.id} {...current} onClose={() => (opened.value = null)} />;
}

const started = (s: AdminSession) => ms(s.starts_at) <= Date.now();

function SessionSheet({ session, all, fromPlayer, onChange, onSettled, onClose }: Opened & { onClose: () => void }) {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [makeupFor, setMakeupFor] = useState<RosterPerson | null>(null);
  const training = useRef<HTMLDivElement>(null);
  const returnToRoster = useRef<{ personId: string; scroll: number } | null>(null);
  const at = ms(session.starts_at);
  const begun = started(session);
  const off = session.club_cancelled;
  const pool = all ?? valueOf(nearSessions.value) ?? [];

  const reload = async () => {
    try {
      setRoster(await loadRoster(session.id));
    } catch {
      /* The skeleton stays; the schedule's count is still right. */
    }
  };
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    const saved = returnToRoster.current;
    if (makeupFor || !saved) return;
    returnToRoster.current = null;
    const body = training.current?.closest('.sheet__body');
    if (!body) return;
    body.scrollTop = saved.scroll;
    body.querySelector<HTMLButtonElement>(`[data-roster-person="${CSS.escape(saved.personId)}"]`)?.focus();
  }, [makeupFor]);

  const coming = roster ? roster.members.filter((m) => !m.status).length + roster.guests.length : session.load;

  /** The line moves to its list at once; the server's roster replaces it, or puts it back with the reason. */
  const mark = async (person: RosterPerson, status: string | null) => {
    if (changing || !roster) return;
    const before = roster;
    setChanging(person.id);
    setRoster({ ...roster, members: roster.members.map((m) => (m.id === person.id ? { ...m, status: status as RosterPerson['status'] } : m)) });
    const done = await setAbsence(session.id, person.id, status);
    try {
      setRoster(await loadRoster(session.id));
    } catch {
      if (!done) setRoster(before);
    }
    setChanging(null);
    onSettled?.();
  };

  const owesMakeup = (p: RosterPerson, guest: boolean) => !guest && !off && (p.status === 'cancelled_with_makeup' || p.status === 'makeup_declined');

  const actions = (person: RosterPerson, guest: boolean): MenuItem[] => {
    const items: MenuItem[] = [];
    if (person.id !== fromPlayer) {
      items.push({
        label: 'Карточка игрока',
        icon: 'person',
        run: () => {
          onClose();
          navigate(`players/${person.id}`);
        },
      });
    }
    if (!isBlankPhone(person.phone)) items.push({ label: 'Позвонить', icon: 'phone', run: () => (location.href = telLink(person.phone)) });
    if (owesMakeup(person, guest)) {
      items.push({
        label: 'Записать на отработку',
        icon: 'calendarPlus',
        separated: true,
        run: () => {
          returnToRoster.current = { personId: person.id, scroll: training.current?.closest('.sheet__body')?.scrollTop ?? 0 };
          setMakeupFor(person);
        },
      });
    }
    if (!guest && !off) {
      let first = true;
      const add = (label: string, icon: MenuItem['icon'], status: string | null, danger = false) => {
        items.push({ label, icon, danger, separated: first && items.length > 0, run: () => void mark(person, status) });
        first = false;
      };
      if (!begun && !person.status) {
        add('Не придёт, с отработкой', 'restore', 'cancelled_with_makeup');
        add('Не придёт, со списанием', 'slash', 'cancelled_late', true);
      } else if (!begun && (person.status === 'cancelled_with_makeup' || person.status === 'makeup_declined')) {
        add('Списать занятие', 'slash', 'cancelled_late', true);
        add('Вернуть в состав', 'restore', null);
      } else if (!begun && person.status === 'cancelled_late') {
        add('Сохранить отработку', 'restore', 'cancelled_with_makeup');
        add('Вернуть в состав', 'restore', null);
      } else if (!begun && person.status === 'makeup_booked') {
        add('Вернуть в состав', 'restore', null);
      } else if (begun && !person.status) {
        add('Не пришёл', 'slash', 'no_show', true);
      } else if (begun && person.status === 'no_show') {
        add('Был на занятии', 'check', null);
      }
    }
    return items;
  };

  const finish = (changed: AdminSession, work: () => Promise<boolean>) => {
    onChange(changed);
    onClose();
    void work().then((done) => {
      if (!done) onChange(session);
      onSettled?.();
    });
  };

  const people = (list: [RosterPerson, boolean][]) =>
    list.length === 0 ? (
      <p class="roster__none">Никого</p>
    ) : (
      list.map(([person, guest]) => {
        const name = fullName(person);
        const status = statusText(person.status, guest) ?? (guest ? 'Гость' : null);
        const items = actions(person, guest);
        return (
          <button
            key={person.id}
            type="button"
            class="roster__person"
            data-roster-person={person.id}
            disabled={changing === person.id || !items.length}
            aria-haspopup="menu"
            onClick={(e) => openMenu(e.currentTarget, items)}
          >
            <Avatar name={name} size={40} />
            <span class="row__main">
              <span class="row__title">{name}</span>
              {status && <span class="row__sub">{status}</span>}
            </span>
            <span class="roster__more">{changing === person.id ? <Spinner /> : <Icon name="more" />}</span>
          </button>
        );
      })
    );

  const skeleton = (count: number) =>
    Array.from({ length: Math.max(1, Math.min(count, 6)) }, (_, i) => (
      <div key={i} class="roster__person" aria-hidden="true">
        <Skeleton width={40} height={40} radius={20} />
        <span class="row__main">
          <Skeleton width={[150, 120, 170, 135, 110, 160][i]} height={15} />
        </span>
      </div>
    ));

  const list = (title: string, count: string | null, entries: [RosterPerson, boolean][] | null, rows: number) => (
    <section class="roster">
      <h3 class="roster__head">
        <span>{title}</span>
        {count && <span class="roster__count">{count}</span>}
      </h3>
      <div class="roster__card">{entries ? people(entries) : skeleton(rows)}</div>
    </section>
  );

  const total = session.roster_size ?? session.load;
  const awayEntries = roster ? roster.members.filter((m) => m.status).map((m) => [m, false] as [RosterPerson, boolean]) : null;

  // Safari on iOS 26 can leave the roster inaccessible when another modal closes over it.
  if (makeupFor) {
    return (
      <MakeupSheet
        person={makeupFor}
        source={session}
        all={pool}
        onClose={() => setMakeupFor(null)}
        onDone={() => {
          void reload();
          onSettled?.();
        }}
      />
    );
  }

  return (
    <Sheet
      title="Занятие"
      onClose={onClose}
      footer={
        !begun &&
        (off ? (
          <Button kind="glass" block onClick={() => finish({ ...session, club_cancelled: false, cancel_note: null, load: coming }, () => restoreSession(session.id))}>
            Вернуть занятие
          </Button>
        ) : (
          <Button kind="danger" block onClick={() => setCancelling(true)}>
            Отменить занятие
          </Button>
        ))
      }
    >
      <div ref={training} class="training admin-training">
        <div class="training__date">
          <h3 class={off ? 'is-struck' : undefined}>{dayMonth(at)}</h3>
          <p>
            <b>
              {weekday(at, true)} · {time(at)}
            </b>
          </p>
        </div>
        <div class="training__court">
          <p class="admin-training__group">
            {session.group.title}
            {session.group.coach_name ? ` · ${session.group.coach_name}` : ''}
          </p>
          <CourtRow court={session.court} />
        </div>
        {off && (
          <div class="club-note">
            <Icon name="close" />
            <div>
              <b>Отменено клубом</b>
              {session.cancel_note?.trim() && <p>{session.cancel_note.trim()}</p>}
            </div>
          </div>
        )}
        {off
          ? list('Были записаны', null, roster ? [...roster.members.map((m) => [m, false] as [RosterPerson, boolean]), ...roster.guests.map((g) => [g, true] as [RosterPerson, boolean])] : null, total)
          : (
            <>
              {list(
                begun ? 'Пришли' : 'Придут',
                `${coming} из ${session.group.capacity}`,
                roster ? [...roster.members.filter((m) => !m.status).map((m) => [m, false] as [RosterPerson, boolean]), ...roster.guests.map((g) => [g, true] as [RosterPerson, boolean])] : null,
                session.load,
              )}
              {(awayEntries ? awayEntries.length > 0 : total > session.load) &&
                list(begun ? 'Не пришли' : 'Не придут', awayEntries ? String(awayEntries.length) : null, awayEntries, total - session.load)}
            </>
          )}
      </div>
      {cancelling && (
        <CancelSessionSheet
          session={session}
          candidates={pool.filter((s) => s.id !== session.id && !s.club_cancelled && ms(s.starts_at) > Date.now() && s.load < s.group.capacity)}
          onClose={() => setCancelling(false)}
          onCancel={(note, replacements) => finish({ ...session, club_cancelled: true, cancel_note: note || null, replacement_ids: replacements }, () => cancelSession(session.id, note, replacements))}
        />
      )}
    </Sheet>
  );
}

/** «Отмена занятия»: the reason the players will read and the dates they may move to. */
function CancelSessionSheet({ session, candidates, onClose, onCancel }: { session: AdminSession; candidates: AdminSession[]; onClose: () => void; onCancel: (note: string, replacements: string[]) => void }) {
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const at = ms(session.starts_at);
  return (
    <Sheet title="Отмена занятия" onClose={onClose} footer={<CancelButton onRun={() => onCancel(note.trim(), chosen)} />}>
      <h3 class="admin-section admin-section--sheet">
        {capitalized(dayText(at))}, {time(at)}
      </h3>
      <div class="fields">
        <div class="field">
          <textarea rows={3} autoComplete="off" placeholder="Причина, её увидят игроки" value={note} maxLength={500} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
        </div>
      </div>
      <h3 class="admin-section admin-section--sheet">Даты замены</h3>
      <div class="admin-options">
        {!candidates.length && <p class="admin-muted">В ближайшие три недели нет занятий со свободными местами.</p>}
        {candidates.map((option) => {
          const on = chosen.includes(option.id);
          const when = ms(option.starts_at);
          return (
            <button
              key={option.id}
              type="button"
              class={`option option--group${on ? ' is-on' : ''}`}
              aria-pressed={on}
              onClick={() => setChosen(on ? chosen.filter((id) => id !== option.id) : [...chosen, option.id])}
            >
              <i class="dot" style={{ background: groupColor(option.group.id) }} />
              <span class="option__text">
                <span>
                  {capitalized(dayText(when))}, {time(when)}
                </span>
                <small>
                  {option.group.title} · свободно {option.group.capacity - option.load}
                </small>
              </span>
              <Check on={on} />
            </button>
          );
        })}
      </div>
      {candidates.length > 0 && <p class="admin-foot">Игроки выберут одну из отмеченных.</p>}
    </Sheet>
  );
}

function CancelButton({ onRun }: { onRun: () => void }) {
  const sheet = useSheet();
  return (
    <Button
      kind="danger"
      block
      class="btn--danger-solid"
      onClick={() => {
        sheet.dismiss();
        onRun();
      }}
    >
      Подтвердить отмену
    </Button>
  );
}

/** The club books a player's make-up into a training of its choice, or offers up to a few dates to pick from. */
export function MakeupSheet({ person, source, all, onClose, onDone }: { person: RosterPerson; source: AdminSession; all: AdminSession[]; onClose: () => void; onDone: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  // The player's own groups are no make-up: they train there anyway, and the server turns such a date down.
  const [own, setOwn] = useState<AdminPlayerGroup[] | null>(() => valueOf(playerList.value)?.find((p) => p.id === person.id)?.groups ?? null);
  useEffect(() => {
    if (own) return;
    let live = true;
    void playerDetail(person.id).then((detail) => live && setOwn(detail?.groups ?? []));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id]);
  const regular = (s: AdminSession) => !!own?.some((g) => g.id === s.group.id && (!g.joined_on || g.joined_on <= s.starts_at.slice(0, 10)));
  const options = own
    ? all
        .filter((s) => s.group.id !== source.group.id && !s.club_cancelled && ms(s.starts_at) > Date.now() && !regular(s))
        .sort((a, b) => ms(a.starts_at) - ms(b.starts_at))
    : null;
  return (
    <Sheet
      title="Отработка"
      onClose={onClose}
      footer={<MakeupButtons person={person} source={source} chosen={(options ?? []).filter((o) => chosen.includes(o.id))} onDone={onDone} />}
    >
      <p class="admin-sheet-who">{fullName(person)}</p>
      <h3 class="admin-section admin-section--sheet">Отработка за {dayText(ms(source.starts_at))}</h3>
      <div class="admin-options">
        {!options &&
          [0, 1, 2].map((i) => (
            <div key={i} class="option option--group" aria-hidden="true">
              <Skeleton width={22} height={22} radius={11} />
              <span class="option__text">
                <Skeleton width={[170, 150, 180][i]} height={15} />
                <Skeleton width={110} height={12} />
              </span>
            </div>
          ))}
        {options && !options.length && <p class="admin-muted">В ближайшие три недели нет занятий в других группах.</p>}
        {options?.map((option) => {
          const on = chosen.includes(option.id);
          const full = option.load >= option.group.capacity;
          const when = ms(option.starts_at);
          return (
            <button
              key={option.id}
              type="button"
              class={`option option--group${on ? ' is-on' : ''}`}
              aria-pressed={on}
              onClick={() => setChosen(on ? chosen.filter((id) => id !== option.id) : [...chosen, option.id])}
            >
              <Check on={on} />
              <i class="dot" style={{ background: groupColor(option.group.id) }} />
              <span class="option__text">
                <span>
                  {capitalized(dayText(when))}, {time(when)}
                </span>
                <small>{option.group.title}</small>
              </span>
              <span class={`option__end${full ? ' is-full' : ''}`}>{full ? 'мест нет' : `${option.load}/${option.group.capacity}`}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

function MakeupButtons({ person, source, chosen, onDone }: { person: RosterPerson; source: AdminSession; chosen: AdminSession[]; onDone: () => void }) {
  const sheet = useSheet();
  const [working, setWorking] = useState<'offer' | 'book' | null>(null);
  const finish = (done: boolean, text: string) => {
    setWorking(null);
    if (!done) return;
    toast(text);
    onDone();
    sheet.dismiss();
  };
  return (
    <div class="sheet-pair">
      <Button
        kind="glass"
        busy={working === 'offer'}
        disabled={!chosen.length || !!working}
        onClick={async () => {
          setWorking('offer');
          finish(await offerMakeups(person.id, source.id, chosen.map((c) => c.id)), 'Даты отправлены игроку');
        }}
      >
        Предложить
      </Button>
      <Button
        busy={working === 'book'}
        disabled={chosen.length !== 1 || !!working}
        onClick={async () => {
          const target = chosen[0];
          if (target.load >= target.group.capacity) {
            const answer = await alertBox('Записать сверх мест?', `В группе «${target.group.title}» ${target.load} из ${target.group.capacity}, будет ${target.load + 1} из ${target.group.capacity}.`, [
              { label: 'Отмена', role: 'cancel' },
              { label: 'Записать', role: 'default' },
            ]);
            if (answer !== 1) return;
          }
          setWorking('book');
          finish(await bookMakeup(person.id, source.id, target.id), 'Игрок записан на отработку');
        }}
      >
        Записать
      </Button>
    </div>
  );
}
