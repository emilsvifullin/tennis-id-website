import { useEffect, useState } from 'preact/hooks';
import { digits, formatPhone, isBlankPhone } from '../../lib/format';
import { fullName, type Court, type Group, type GroupDetail, type GroupMember } from '../../lib/models';
import { addDays, monthStart } from '../../lib/moscow';
import { href, navigate } from '../../lib/router';
import {
  applicants,
  catalog,
  closeCourts,
  closeGroups,
  generateGroup,
  groupDetail,
  loadCatalog,
  loadPlayers,
  moveMember,
  players,
  saveCourt,
  saveGroup,
  setMembers,
  valueOf,
  type GroupForm,
} from '../../state/admin';
import { Select, TimeSelect } from '../../ui/pickers';
import { Icon } from '../../ui/icons';
import { Avatar, Button, Skeleton, Spinner } from '../../ui/kit';
import { alertBox, confirmBox, infoBox, openMenu, Sheet, toast, useSheet, type MenuItem } from '../../ui/overlays';
import { Check, LEVELS, LoadFailed, PersonSkeleton, PlacesBar, SearchField, SectionTitle, Stepper, SubPage, groupColor, levelTitle, slotText, weekday } from './parts';

/**
 * «Группы и корты», as the app's `AdminGroupsView`: what the schedule is made from. Groups with their slot and
 * places, each a page of its own with its players; courts with their address.
 */

/** The last day of next month, as far as «Расписание» on a group lays its trainings out. */
function endOfNextMonth(): number {
  return addDays(monthStart(addDays(monthStart(addDays(monthStart(Date.now()), 40)), 40)), -1);
}

export function GroupsPage() {
  const [editing, setEditing] = useState<{ kind: 'group'; group: Group | null } | { kind: 'court'; court: Court | null } | null>(null);
  useEffect(() => {
    void loadCatalog();
    if (players.value.state !== 'loaded') void loadPlayers();
  }, []);
  const load = catalog.value;

  const closeGroup = async (group: Group) => {
    if (!(await confirmBox('Удалить группу?', `Будущие тренировки «${group.title}» отменятся; игроки, оплатившие их, выберут замену или отработку. Это нельзя отменить.`, 'Удалить'))) return;
    const result = await closeGroups([group.id]);
    if (result && result.called_off > 0) void infoBox(`Отменено оплаченных тренировок: ${result.called_off}`, 'Игроки выберут замену или отработку.');
  };

  const groupMenu = (anchor: HTMLElement, group: Group) =>
    openMenu(anchor, [
      {
        label: 'Составить расписание',
        icon: 'calendarPlus',
        run: async () => {
          const made = await generateGroup(group.id, endOfNextMonth());
          if (made !== null) void infoBox(made === 0 ? 'Тренировки уже в расписании' : `Добавлено тренировок: ${made}`);
        },
      },
      { label: 'Изменить', icon: 'pencil', run: () => setEditing({ kind: 'group', group }) },
      { label: 'Удалить', icon: 'trash', danger: true, separated: true, run: () => void closeGroup(group) },
    ]);

  return (
    <SubPage title="Группы и корты" back="settings">
      {load.state === 'loading' ? (
        <>
          <SectionTitle>Группы</SectionTitle>
          {/* As the list will be: «Новая группа», then groups with their colour, slot and places. */}
          <div class="group" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} class={`row${i ? ' row--skeleton' : ''}`} aria-hidden="true">
                <Skeleton width={i ? 10 : 28} height={i ? 10 : 28} radius={i ? 5 : 14} />
                <span class="row__main">
                  <Skeleton width={[120, 130, 110, 150][i]} height={15} />
                  {i > 0 && <Skeleton width={[0, 170, 150, 190][i]} height={12} />}
                </span>
                {i > 0 && <Skeleton width={28} height={13} />}
              </div>
            ))}
          </div>
        </>
      ) : load.state === 'failed' ? (
        <LoadFailed text={load.error} onRetry={loadCatalog} />
      ) : (
        <>
          <SectionTitle>Группы</SectionTitle>
          <div class="group">
            <button type="button" class="row row--action" disabled={!load.value.courts.length} onClick={() => setEditing({ kind: 'group', group: null })}>
              <span class="row__icon">
                <Icon name="plus" />
              </span>
              <span class="row__main">
                <span class="row__title">Новая группа</span>
                {!load.value.courts.length && <span class="row__sub">Сначала добавьте корт</span>}
              </span>
            </button>
            {load.value.groups.map((g) => {
              const court = load.value.courts.find((c) => c.id === g.court_id);
              const full = (g.members ?? 0) >= g.capacity;
              return (
                <div key={g.id} class="row row--group">
                  <a class="row--group__link" href={href(`settings/groups/${g.id}`)}>
                    <i class="dot" style={{ background: groupColor(g.id) }} />
                    <span class="row__main">
                      <span class="row__title">{g.title}</span>
                      <span class="row__sub">{[slotText(g.weekday, g.starts_at), court?.name].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span class={`row__count${full ? ' is-full' : ''}`}>
                      {g.members ?? 0}/{g.capacity}
                    </span>
                  </a>
                  <button type="button" class="icon-btn icon-btn--bare icon-btn--sm" aria-label={`Действия с группой «${g.title}»`} aria-haspopup="menu" onClick={(e) => groupMenu(e.currentTarget, g)}>
                    <Icon name="more" />
                  </button>
                </div>
              );
            })}
          </div>
          {!load.value.groups.length && <p class="admin-foot">Нет групп</p>}

          <SectionTitle>Корты</SectionTitle>
          <div class="group">
            <button type="button" class="row row--action" onClick={() => setEditing({ kind: 'court', court: null })}>
              <span class="row__icon">
                <Icon name="plus" />
              </span>
              <span class="row__main">
                <span class="row__title">Новый корт</span>
              </span>
            </button>
            {load.value.courts.map((c) => (
              <button key={c.id} type="button" class="row" onClick={() => setEditing({ kind: 'court', court: c })}>
                <span class="row__main">
                  <span class="row__title">{c.name}</span>
                  {c.address && <span class="row__sub">{c.address}</span>}
                </span>
                <Icon name="chevronRight" class="row__chevron" />
              </button>
            ))}
          </div>
        </>
      )}
      {editing?.kind === 'group' && <GroupFormSheet group={editing.group} onClose={() => setEditing(null)} />}
      {editing?.kind === 'court' && <CourtFormSheet court={editing.court} onClose={() => setEditing(null)} />}
    </SubPage>
  );
}

// MARK: One group

export function GroupPage({ id }: { id: string }) {
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [edits, setEdits] = useState(false);
  const [adds, setAdds] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [working, setWorking] = useState<Set<string>>(new Set());

  const load = async () => {
    const loaded = await groupDetail(id);
    if (loaded) setDetail(loaded);
    else setMissing(true);
  };
  useEffect(() => {
    void load();
    if (catalog.value.state === 'failed') void loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const groups = valueOf(catalog.value)?.groups ?? [];
  const known = groups.find((g) => g.id === id);
  const others = groups.filter((g) => g.id !== id);
  const court = valueOf(catalog.value)?.courts.find((c) => c.id === (detail ?? known)?.court_id);
  const title = detail?.title ?? known?.title ?? 'Группа';

  const drop = (member: GroupMember) => detail && setDetail({ ...detail, members: detail.members.filter((m) => m.id !== member.id) });

  const remove = async (member: GroupMember) => {
    setWorking(new Set([...working, member.id]));
    drop(member);
    await setMembers(id, [member.id], false);
    await load();
    setWorking((w) => new Set([...w].filter((x) => x !== member.id)));
  };

  const move = async (member: GroupMember, to: Group) => {
    const taken = to.members ?? to.capacity;
    let beyond = false;
    if (taken >= to.capacity) {
      const answer = await alertBox('Перевести сверх мест?', `В группе «${to.title}» ${taken} из ${to.capacity}, будет ${taken + 1} из ${to.capacity}.`, [
        { label: 'Отмена', role: 'cancel' },
        { label: 'Перевести', role: 'default' },
      ]);
      if (answer !== 1) return;
      beyond = true;
    }
    drop(member);
    if (await moveMember(member.id, id, to.id, beyond)) toast(`Переведён в «${to.title}»`);
    await load();
  };

  const memberMenu = (anchor: HTMLElement, member: GroupMember) => {
    const items: MenuItem[] = [{ label: 'Карточка игрока', icon: 'person', run: () => navigate(`players/${member.id}`) }];
    if (others.length) {
      items.push({
        label: 'Перевести в группу',
        icon: 'move',
        separated: true,
        run: () =>
          openMenu(
            anchor,
            others.map((g) => ({ label: `${g.title} · ${g.members ?? 0}/${g.capacity}`, run: () => void move(member, g) })),
          ),
      });
    }
    items.push({ label: 'Убрать из группы', icon: 'personMinus', danger: true, separated: !others.length, run: () => void remove(member) });
    openMenu(anchor, items);
  };

  if (missing && !detail) {
    return (
      <SubPage title="Группа" back="settings/groups">
        <p class="admin-muted">Группа удалена.</p>
      </SubPage>
    );
  }
  // Until the group itself comes, the catalog's copy draws the card and the count, so nothing jumps when it does.
  const shown = detail ?? known;
  const taken = detail ? detail.members.length : (known?.members ?? 0);
  const free = shown ? Math.max(0, shown.capacity - taken) : 0;

  return (
    <SubPage
      title={title}
      back="settings/groups"
      heading=""
      actions={
        <button type="button" class="capsule" disabled={!detail} onClick={() => setEdits(true)}>
          Изменить
        </button>
      }
    >
      {shown ? (
        <div class="slot">
          <span class="slot__stripe" style={{ background: groupColor(shown.id) }} />
          <div class="slot__main">
            <h2 class="slot__title">{shown.title}</h2>
            <p class="slot__when">
              {slotText(shown.weekday, shown.starts_at)} · {shown.duration_minutes} мин
            </p>
            <p class="slot__meta">
              {shown.coach_name && (
                <span>
                  <Icon name="person" />
                  {shown.coach_name}
                </span>
              )}
              {court && (
                <span>
                  <Icon name="pin" />
                  {court.name}
                </span>
              )}
            </p>
            <PlacesBar taken={taken} capacity={shown.capacity} />
          </div>
        </div>
      ) : (
        <div class="slot" aria-hidden="true">
          <span class="slot__stripe" />
          <div class="slot__main">
            <Skeleton width={170} height={22} />
            <Skeleton width={210} height={13} />
            <Skeleton width={150} height={13} />
          </div>
        </div>
      )}

      <SectionTitle end={shown ? `${taken} из ${shown.capacity}` : undefined}>Игроки</SectionTitle>
      <div class="group">
        <button type="button" class="row row--action" disabled={!detail} onClick={() => setAdds(true)}>
          <span class="row__icon">
            <Icon name="personPlus" />
          </span>
          <span class="row__main">
            <span class="row__title">Добавить игроков</span>
          </span>
          {shown && free === 0 && <span class="row__value">мест нет</span>}
        </button>
        {detail ? (
          <>
            {!detail.members.length && (
              <div class="row">
                <span class="row__main dim">Нет игроков</span>
              </div>
            )}
            {detail.members.map((m) => (
              <div key={m.id} class={`row row--person${working.has(m.id) ? ' is-working' : ''}`}>
                <a class="row--group__link" href={href(`players/${m.id}`)}>
                  <Avatar name={fullName(m)} size={40} />
                  <span class="row__main">
                    <span class="row__title">{fullName(m)}</span>
                    <span class="row__sub">{isBlankPhone(m.phone) ? m.email : formatPhone(m.phone)}</span>
                  </span>
                </a>
                {working.has(m.id) ? (
                  <Spinner />
                ) : (
                  <button type="button" class="icon-btn icon-btn--bare icon-btn--sm" aria-label={`Действия: ${fullName(m)}`} aria-haspopup="menu" onClick={(e) => memberMenu(e.currentTarget, m)}>
                    <Icon name="more" />
                  </button>
                )}
              </div>
            ))}
          </>
        ) : (
          Array.from({ length: Math.min(known?.members ?? 3, 12) }, (_, i) => <PersonSkeleton key={i} index={i} />)
        )}
      </div>

      <SectionTitle>Тренировки</SectionTitle>
      <div class="group">
        <div class="row">
          <span class="row__main">
            <span class="row__title">Впереди</span>
          </span>
          <span class="row__value">{detail ? detail.upcoming : <Skeleton width={18} height={13} />}</span>
        </div>
        <button
          type="button"
          class="row"
          disabled={!detail || planning}
          aria-busy={planning || undefined}
          onClick={async () => {
            setPlanning(true);
            const made = await generateGroup(id, endOfNextMonth());
            if (made !== null) await load();
            setPlanning(false);
            if (made === null) return;
            void infoBox(made === 0 ? 'Тренировки уже в расписании' : `Добавлено тренировок: ${made}`);
          }}
        >
          <span class="row__main">
            <span class="row__title">Составить расписание</span>
            <span class="row__sub">До конца следующего месяца</span>
          </span>
          {planning ? <Spinner /> : <Icon name="calendarPlus" class="row__chevron" />}
        </button>
      </div>

      <div class="group admin-gap-lg">
        <button
          type="button"
          class="row row--danger"
          onClick={async () => {
            if (!(await confirmBox('Удалить группу?', `Будущие тренировки «${title}» отменятся; игроки, оплатившие их, выберут замену или отработку. Это нельзя отменить.`, 'Удалить'))) return;
            navigate('settings/groups', { replace: true });
            const result = await closeGroups([id]);
            if (result && result.called_off > 0) void infoBox(`Отменено оплаченных тренировок: ${result.called_off}`, 'Игроки выберут замену или отработку.');
          }}
        >
          Удалить группу
        </button>
      </div>

      {edits && detail && <GroupFormSheet group={detail as unknown as Group} onClose={() => setEdits(false)} onSaved={load} />}
      {adds && detail && <AddPlayersSheet group={detail} onClose={() => setAdds(false)} onDone={load} />}
    </SubPage>
  );
}

// MARK: Forms

function GroupFormSheet({ group, onClose, onSaved }: { group: Group | null; onClose: () => void; onSaved?: () => Promise<void> }) {
  const courts = valueOf(catalog.value)?.courts ?? [];
  const [form, setForm] = useState<GroupForm>(() => ({
    title: group?.title ?? '',
    court: group?.court_id ?? courts[0]?.id ?? '',
    weekday: group?.weekday ?? 1,
    time: group?.starts_at.slice(0, 5) ?? '19:00',
    duration: group?.duration_minutes ?? 90,
    capacity: group?.capacity ?? 6,
    coach: group?.coach_name ?? '',
  }));
  const set = <K extends keyof GroupForm>(key: K, value: GroupForm[K]) => setForm({ ...form, [key]: value });
  const valid = form.title.trim() && form.court && /^\d{2}:\d{2}$/.test(form.time);
  return (
    <Sheet title={group ? 'Группа' : 'Новая группа'} onClose={onClose} footer={<SaveGroup group={group} form={form} valid={!!valid} onSaved={onSaved} />}>
      <div class="fields">
        <label class="field field--labeled">
          <span>Название</span>
          <input type="text" autoComplete="off" value={form.title} placeholder="Например, «Начинающие»" maxLength={60} onInput={(e) => set('title', (e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label class="field field--labeled">
          <span>Тренер</span>
          <input type="text" autoComplete="off" value={form.coach} placeholder="Имя" autoCapitalize="words" maxLength={60} onInput={(e) => set('coach', (e.currentTarget as HTMLInputElement).value)} />
        </label>
      </div>
      <div class="fields admin-gap">
        <div class="field field--labeled">
          <span>Корт</span>
          <Select label="Корт" value={form.court} placeholder="Выберите" options={courts.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => set('court', v)} />
        </div>
        <div class="field field--labeled">
          <span>День</span>
          <Select label="День" value={form.weekday} options={[1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: weekday(d) }))} onChange={(v) => set('weekday', v)} />
        </div>
        <div class="field field--labeled">
          <span>Время</span>
          <TimeSelect label="Время" value={form.time} onChange={(v) => set('time', v)} />
        </div>
        <div class="field field--stepper">
          <span>Длительность: {form.duration} мин</span>
          <Stepper label="Длительность" value={form.duration} min={30} max={180} step={15} onChange={(v) => set('duration', v)} />
        </div>
        <div class="field field--stepper">
          <span>Мест: {form.capacity}</span>
          <Stepper label="Мест" value={form.capacity} min={1} max={20} onChange={(v) => set('capacity', v)} />
        </div>
      </div>
      {group && <p class="admin-foot">Новые день и время будут у тренировок, добавленных после сохранения.</p>}
    </Sheet>
  );
}

function SaveGroup({ group, form, valid, onSaved }: { group: Group | null; form: GroupForm; valid: boolean; onSaved?: () => Promise<void> }) {
  const sheet = useSheet();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      block
      busy={busy}
      disabled={!valid}
      onClick={async () => {
        setBusy(true);
        const done = await saveGroup(group?.id ?? null, { ...form, title: form.title.trim(), coach: form.coach.trim() });
        setBusy(false);
        if (!done) return;
        await onSaved?.();
        sheet.dismiss();
        toast(group ? 'Группа сохранена' : 'Группа создана');
      }}
    >
      Сохранить
    </Button>
  );
}

function CourtFormSheet({ court, onClose }: { court: Court | null; onClose: () => void }) {
  const [name, setName] = useState(court?.name ?? '');
  const [address, setAddress] = useState(court?.address ?? '');
  return (
    <Sheet title={court ? 'Корт' : 'Новый корт'} onClose={onClose} footer={<SaveCourt court={court} name={name} address={address} />}>
      <div class="fields">
        <label class="field field--labeled">
          <span>Название</span>
          <input type="text" autoComplete="off" value={name} placeholder="Например, «VITASPORT»" maxLength={60} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label class="field field--labeled">
          <span>Адрес</span>
          <input type="text" autoComplete="off" value={address} placeholder="Улица, дом" maxLength={160} onInput={(e) => setAddress((e.currentTarget as HTMLInputElement).value)} />
        </label>
      </div>
      {court && <DeleteCourt court={court} />}
    </Sheet>
  );
}

function SaveCourt({ court, name, address }: { court: Court | null; name: string; address: string }) {
  const sheet = useSheet();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      block
      busy={busy}
      disabled={!name.trim()}
      onClick={async () => {
        setBusy(true);
        const done = await saveCourt(court?.id ?? null, name.trim(), address.trim());
        setBusy(false);
        if (!done) return;
        sheet.dismiss();
        toast(court ? 'Корт сохранён' : 'Корт добавлен');
      }}
    >
      Сохранить
    </Button>
  );
}

function DeleteCourt({ court }: { court: Court }) {
  const sheet = useSheet();
  return (
    <div class="group admin-gap-lg">
      <button
        type="button"
        class="row row--danger"
        onClick={async () => {
          const busy = (valueOf(catalog.value)?.groups ?? []).filter((g) => g.court_id === court.id);
          if (busy.length) {
            void infoBox(`Корт «${court.name}» занят`, `На нём идут группы: ${busy.map((g) => g.title).join(', ')}.`);
            return;
          }
          if (!(await confirmBox('Удалить корт?', `«${court.name}»`, 'Удалить'))) return;
          sheet.dismiss();
          await closeCourts([court.id]);
        }}
      >
        Удалить корт
      </button>
    </div>
  );
}

// MARK: Adding players

type LevelFilter = 'all' | 'unset' | string;

/** Players to add to a group, several at once: those waiting for a group first, then everyone else not in it. */
function AddPlayersSheet({ group, onClose, onDone }: { group: GroupDetail; onClose: () => void; onDone: () => Promise<void> }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LevelFilter>('all');
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    void loadPlayers();
  }, []);
  const inGroup = new Set(group.members.map((m) => m.id));
  const query = search.trim().toLowerCase();
  const number = digits(query);
  type Person = { id: string; first_name: string; last_name: string; email: string; phone: string; level?: string | null };
  const found = (p: Person) =>
    !query ||
    fullName(p).toLowerCase().includes(query) ||
    p.email.toLowerCase().includes(query) ||
    levelTitle(p.level).toLowerCase().includes(query) ||
    (!!number && digits(p.phone).includes(number));
  const admits = (option: LevelFilter, level: string | null | undefined) =>
    option === 'all' || (option === 'unset' ? !LEVELS.some((l) => l.value === level) : level === option);
  // The group's level: the one most of its players have. Those of it come first; nobody is hidden for it.
  const counts = new Map<string, number>();
  for (const m of group.members) if (m.level && LEVELS.some((l) => l.value === m.level)) counts.set(m.level, (counts.get(m.level) ?? 0) + 1);
  const groupLevel = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const levelFirst = <T extends Person>(list: T[]) => (groupLevel ? [...list.filter((p) => p.level === groupLevel), ...list.filter((p) => p.level !== groupLevel)] : list);

  const allWaiting = levelFirst((valueOf(applicants.value) ?? []).filter((a) => !inGroup.has(a.id) && found(a)));
  const waitingIds = new Set(allWaiting.map((a) => a.id));
  const allOthers = levelFirst((valueOf(players.value) ?? []).filter((p) => p.role === 'player' && !inGroup.has(p.id) && p.groups.length > 0 && !waitingIds.has(p.id) && found(p)));
  const waitingShown = allWaiting.filter((a) => admits(filter, a.level));
  const othersShown = allOthers.filter((p) => admits(filter, p.level));
  const everyone = [...allWaiting, ...allOthers];
  const free = Math.max(0, group.capacity - group.members.length);
  const loading = players.value.state === 'loading';
  const since = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' });
  const filters: { value: LevelFilter; title: string }[] = [{ value: 'all', title: 'Все' }, ...LEVELS, { value: 'unset', title: 'Без уровня' }];

  const row = (p: { id: string; first_name: string; last_name: string; phone: string; level?: string | null }, detail: string) => {
    const on = picked.includes(p.id);
    return (
      <button key={p.id} type="button" class="row row--person" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])}>
        <Check on={on} />
        <Avatar name={fullName(p)} size={40} />
        <span class="row__main">
          <span class="row__title">{fullName(p)}</span>
          <span class="row__sub">{detail}</span>
        </span>
      </button>
    );
  };

  return (
    <Sheet
      title="Добавить игроков"
      onClose={onClose}
      wide
      footer={
        <>
          <p class="admin-foot admin-foot--center">
            {!picked.length
              ? `Свободно мест: ${free}`
              : picked.length > free
                ? `Выбрано: ${picked.length} · сверх мест: ${picked.length - free}`
                : `Выбрано: ${picked.length} · свободно мест: ${free - picked.length}`}
          </p>
          <AddButton group={group} picked={picked} free={free} onDone={onDone} />
        </>
      }
    >
      <p class="admin-sheet-who">{group.title}</p>
      <SearchField value={search} onInput={setSearch} placeholder="Имя, телефон или уровень" />
      {!loading && (
        <div class="chips" role="group" aria-label="Уровень">
          {filters.map((option) => {
            const count = everyone.filter((p) => admits(option.value, p.level)).length;
            if (option.value !== 'all' && option.value !== filter && !count) return null;
            const on = option.value === filter;
            return (
              <button key={option.value} type="button" class={`chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => setFilter(option.value)}>
                {option.title}
                <span class="chip__count tabular">{count}</span>
              </button>
            );
          })}
        </div>
      )}
      {loading ? (
        <div class="group admin-gap" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <PersonSkeleton key={i} index={i} />
          ))}
        </div>
      ) : !waitingShown.length && !othersShown.length ? (
        <p class="admin-muted admin-gap">{query ? 'Никого не нашлось.' : filter !== 'all' ? `Нет игроков с уровнем «${filters.find((f) => f.value === filter)?.title ?? ''}».` : 'Все игроки уже в этой группе.'}</p>
      ) : (
        <>
          {waitingShown.length > 0 && (
            <>
              <SectionTitle>Ждут группу</SectionTitle>
              <div class="group">{waitingShown.map((a) => row(a, `${levelTitle(a.level)} · ждёт с ${since.format(new Date(a.waiting_since ?? a.created_at))}`))}</div>
            </>
          )}
          {othersShown.length > 0 && (
            <>
              <SectionTitle>Из других групп</SectionTitle>
              <div class="group">{othersShown.map((p) => row(p, `${levelTitle(p.level)} · ${p.groups.map((g) => g.title).join(', ')}`))}</div>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

function AddButton({ group, picked, free, onDone }: { group: GroupDetail; picked: string[]; free: number; onDone: () => Promise<void> }) {
  const sheet = useSheet();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      block
      busy={busy}
      disabled={!picked.length}
      onClick={async () => {
        let beyond = false;
        if (picked.length > free) {
          const yes = await confirmBox(
            'Добавить сверх мест?',
            `В группе «${group.title}» ${group.members.length} из ${group.capacity}, будет ${group.members.length + picked.length} из ${group.capacity}.`,
            'Добавить',
            false,
          );
          if (!yes) return;
          beyond = true;
        }
        setBusy(true);
        const done = await setMembers(group.id, picked, true, beyond);
        if (done) await onDone();
        setBusy(false);
        if (!done) return;
        sheet.dismiss();
        toast(picked.length === 1 ? 'Игрок добавлен' : `Добавлено игроков: ${picked.length}`);
      }}
    >
      Добавить
    </Button>
  );
}

