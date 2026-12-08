import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  digits,
  formatPhone,
  isBlankPhone,
  telLink,
  timesAWeek,
} from "../../lib/format";
import {
  fullName,
  type AdminFrequencyRequest,
  type AdminPlayerDetail,
  type AdminSession,
  type Payment,
  type RosterPerson,
  type ScheduleSession,
  type TrialRequest,
} from "../../lib/models";
import {
  addDays,
  dayMonth,
  monthShort,
  monthStart,
  ms,
  parts,
  time,
} from "../../lib/moscow";
import { toApiError } from "../../lib/errors";
import { href, navigate } from "../../lib/router";
import { useWide } from "../../lib/hooks";
import {
  applicants,
  catalog,
  confirmPayment,
  decideFrequencyRequest,
  deletePlayer,
  deleteTrial,
  frequencyRequests,
  loadFrequencyRequests,
  loadCatalog,
  loadPayments,
  loadPlayers,
  loadTrials,
  newTrials,
  openFrequencyRequests,
  payments,
  playerDetail,
  players,
  playersQuery,
  sessionContext,
  setLevel,
  setMember,
  setTrialStatus,
  threads,
  trials,
  valueOf,
} from "../../state/admin";
import { Icon, type IconName } from "../../ui/icons";
import { Avatar, Button, copyText, Skeleton, Spinner } from "../../ui/kit";
import {
  alertBox,
  confirmBox,
  openMenu,
  Sheet,
  toast,
  useSheet,
} from "../../ui/overlays";
import { Page } from "../../ui/shell";
import { MakeupSheet, openSession } from "./AdminSession";
import {
  Check,
  LinkRow,
  LoadFailed,
  PaymentLine,
  PersonLine,
  PersonSkeleton,
  SearchField,
  SectionTitle,
  SubPage,
  TabTitle,
  capitalized,
  day as dayText,
  levelTitle,
  LEVELS,
  slotText,
  useDebounced,
  when,
  ConfirmPaymentButton,
} from "./parts";

/** The players' tab, as the app's: everyone first, then what waits for the club — a trial to call back, a bill to
 * mark, a group to give — each with its count in a clay badge. */
export function PlayersRoot() {
  useEffect(() => {
    void loadPlayers(playersQuery.value);
    void loadPayments();
    void loadTrials();
    void loadFrequencyRequests();
  }, []);
  const list = valueOf(players.value);
  const everyone =
    list && !playersQuery.value
      ? list.filter((p) => p.role === "player").length
      : null;
  const open = (valueOf(trials.value) ?? []).filter(
    (t) => t.status === "new" || t.status === "contacted",
  ).length;
  const pending = (valueOf(payments.value) ?? []).filter(
    (p) => p.status === "pending",
  ).length;
  const waiting = valueOf(applicants.value)?.length ?? 0;
  const wide = useWide();
  const loaded = (load: { state: string }) => load.state === "loaded";
  if (wide)
    return (
      <Page wall="club" documentTitle="Игроки">
        <TabTitle title="Игроки" />
        <div class="stat-tiles">
          <StatTile
            index={0}
            to="players/all"
            icon="people"
            title="Все игроки"
            value={everyone}
            hint="в группах и без"
            hero
          />
          <StatTile
            index={1}
            to="players/trials"
            icon="ball"
            title="Заявки на пробное"
            value={loaded(trials.value) ? open : null}
            hint={newTrials.value ? "есть новые" : "новых нет"}
            hot={newTrials.value > 0}
          />
          <StatTile
            index={2}
            to="players/frequency"
            icon="updown"
            title="Смена частоты"
            value={
              loaded(frequencyRequests.value)
                ? openFrequencyRequests.value
                : null
            }
            hint="ждут решения"
            hot={openFrequencyRequests.value > 0}
          />
          <StatTile
            index={3}
            to="players/payments"
            icon="ruble"
            title="Ждут оплаты"
            value={loaded(payments.value) ? pending : null}
            hint="переводы к проверке"
            hot={pending > 0}
          />
          <StatTile
            index={4}
            to="players/waiting"
            icon="hourglass"
            title="Лист ожидания"
            value={loaded(applicants.value) ? waiting : null}
            hint="ждут место в группе"
          />
        </div>
      </Page>
    );
  return (
    <Page wall="club" documentTitle="Игроки">
      <TabTitle title="Игроки" />
      <div class="group">
        <LinkRow
          to="players/all"
          icon="people"
          title="Все игроки"
          value={everyone}
        />
      </div>
      <div class="group">
        <LinkRow
          to="players/trials"
          icon="ball"
          title="Заявки на пробное"
          value={valueOf(trials.value) ? open : null}
          badge={newTrials.value}
        />
        <LinkRow
          to="players/frequency"
          icon="updown"
          title="Смена частоты"
          badge={openFrequencyRequests.value}
        />
        <LinkRow
          to="players/payments"
          icon="ruble"
          title="Ждут оплаты"
          badge={pending}
        />
        <LinkRow
          to="players/waiting"
          icon="hourglass"
          title="Лист ожидания"
          badge={waiting}
        />
      </div>
    </Page>
  );
}

/** A count on a wide screen: what it is, the number large, a grey word under it; clay when it waits on the club. */
function StatTile({
  to,
  icon,
  title,
  value,
  hint,
  hot,
  hero,
  index,
}: {
  to: string;
  icon: IconName;
  title: string;
  value: number | null;
  hint: string;
  hot?: boolean;
  hero?: boolean;
  index: number;
}) {
  return (
    <a
      class={`stat-tile${hot ? " is-hot" : ""}${hero ? " stat-tile--hero" : ""}`}
      href={href(to)}
      style={{ "--i": index } as Record<string, number>}
    >
      <span class="stat-tile__head">
        <span class="stat-tile__icon">
          <Icon name={icon} />
        </span>
        <span>{title}</span>
        <Icon name="chevronRight" class="stat-tile__chevron" />
      </span>
      {value === null ? (
        <Skeleton width={56} height={44} radius={10} />
      ) : (
        <b key={value} class="stat-tile__value">
          {value}
        </b>
      )}
      <span class="stat-tile__hint">{hint}</span>
    </a>
  );
}

/** Every player, searched by name, address or number. */
export function AllPlayers() {
  const [search, setSearch] = useState(playersQuery.value);
  const query = useDebounced(search.trim());
  useEffect(() => {
    void loadPlayers(query);
  }, [query]);
  // Leaving with a search on: the full list is back for the next visit.
  useEffect(
    () => () => {
      if (playersQuery.value) void loadPlayers("");
    },
    [],
  );
  const load = players.value;
  let body;
  if (load.state === "loading") {
    body = (
      <div class="group" aria-busy="true">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <PersonSkeleton key={i} index={i} />
        ))}
      </div>
    );
  } else if (load.state === "failed") {
    body = <LoadFailed text={load.error} onRetry={() => loadPlayers(query)} />;
  } else {
    const list = load.value.filter((p) => p.role === "player");
    if (!list.length && playersQuery.value !== query) body = null;
    else if (!list.length)
      body = (
        <p class="admin-muted">
          {query
            ? "Никого не нашлось."
            : "Игроки появятся здесь, когда зарегистрируются."}
        </p>
      );
    else
      body = (
        <div class="group fade-in" key={playersQuery.value}>
          {list.map((p) => (
            <PersonLine
              key={p.id}
              to={`players/${p.id}`}
              name={fullName(p)}
              path={p.avatar_path}
              detail={p.groups.map((g) => g.title).join(", ") || "Без группы"}
              owes={p.pending_payment}
            />
          ))}
        </div>
      );
  }
  return (
    <SubPage title="Все игроки" back="players">
      <SearchField
        value={search}
        onInput={setSearch}
        placeholder="Имя, почта или телефон"
      />
      {body}
    </SubPage>
  );
}

/** Who has signed up and waits for a group, the one who began to wait last first. */
export function WaitingList() {
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (applicants.value.state !== "loaded")
      void loadPlayers(playersQuery.value);
  }, []);
  const load = applicants.value;
  const query = search.trim().toLowerCase();
  const number = digits(query);
  const all = (valueOf(load) ?? [])
    .slice()
    .sort(
      (a, b) =>
        ms(b.waiting_since ?? b.created_at) -
        ms(a.waiting_since ?? a.created_at),
    )
    .filter(
      (a) =>
        !query ||
        fullName(a).toLowerCase().includes(query) ||
        a.email.toLowerCase().includes(query) ||
        (!!number && digits(a.phone).includes(number)),
    );
  return (
    <SubPage title="Лист ожидания" back="players">
      <SearchField
        value={search}
        onInput={setSearch}
        placeholder="Имя, почта или телефон"
      />
      {load.state === "loading" ? (
        <div class="group" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <PersonSkeleton key={i} index={i} />
          ))}
        </div>
      ) : load.state === "failed" ? (
        <LoadFailed text={load.error} onRetry={() => loadPlayers()} />
      ) : !all.length ? (
        <p class="admin-muted">
          {query ? "Никого не нашлось." : "Никто не ждёт группу."}
        </p>
      ) : (
        <div class="group">
          {all.map((a) => (
            <PersonLine
              key={a.id}
              to={`players/${a.id}`}
              name={fullName(a)}
              detail={`${levelTitle(a.level)} · ждёт с ${parts(ms(a.waiting_since ?? a.created_at)).day} ${monthShort(ms(a.waiting_since ?? a.created_at))}`}
            />
          ))}
        </div>
      )}
    </SubPage>
  );
}

/** The bills waiting to be marked, the ones the player says are paid first: the club checks those in the bank. */
export function PendingPayments() {
  useEffect(() => {
    void loadPayments();
  }, []);
  const load = payments.value;
  const pending = (valueOf(load) ?? [])
    .filter((p) => p.status === "pending")
    .sort((a, b) => Number(!!b.reported_at) - Number(!!a.reported_at));
  return (
    <SubPage title="Ждут оплаты" back="players">
      {load.state === "loading" ? (
        <div class="group" aria-busy="true">
          {[0, 1].map((i) => (
            <PersonSkeleton key={i} index={i} />
          ))}
        </div>
      ) : load.state === "failed" ? (
        <LoadFailed text={load.error} onRetry={loadPayments} />
      ) : !pending.length ? (
        <p class="admin-muted">Все оплаты отмечены.</p>
      ) : (
        <div class="group">
          {pending.map((p) => {
            const name = fullName(p.player);
            return (
              <div key={p.id} class="row row--person admin-bill-row">
                <a
                  class="admin-bill-row__who"
                  href={href(`players/${p.player.id}`)}
                >
                  <Avatar name={name} size={40} />
                  <span class="row__main">
                    <span class="row__title">{name}</span>
                    {p.reported_at ? (
                      <span class="row__sub admin-strong row__note">
                        <span class="nowrap">
                          {p.amount.toLocaleString("ru-RU")}&nbsp;₽ ·
                        </span>{" "}
                        <span class="nowrap">
                          перевод {dayMonth(ms(p.reported_at))}
                        </span>
                      </span>
                    ) : (
                      <span class="row__sub row__note">
                        <span class="nowrap">
                          {p.amount.toLocaleString("ru-RU")}&nbsp;₽ ·
                        </span>{" "}
                        <span class="nowrap">
                          с {dayMonth(ms(p.created_at))}
                        </span>
                      </span>
                    )}
                  </span>
                </a>
                <ConfirmPaymentButton
                  onConfirm={(method) => void confirmed(p.id, method)}
                />
              </div>
            );
          })}
        </div>
      )}
    </SubPage>
  );
}

async function confirmed(
  id: string,
  method: "cash" | "transfer",
): Promise<boolean> {
  const done = await confirmPayment(id, method);
  if (done) toast("Оплата отмечена");
  return done;
}

// MARK: Trial requests

const TRIAL_STATUSES = ["new", "contacted", "booked", "declined"];
const trialStatus = (raw: string) =>
  ({ contacted: "Связались", booked: "Записан на пробное", declined: "Отказ" })[
    raw
  ] ?? "Новая";
const trialLevel = (raw: string | null) =>
  raw
    ? ((
        {
          beginner: "С нуля",
          some: "Есть опыт",
          confident: "Уверенный игрок",
        } as Record<string, string>
      )[raw] ?? null)
    : null;
function trialWhom(t: TrialRequest): string {
  if (t.for_whom !== "child") return "Взрослый";
  if (t.child_age == null) return "Ребёнок";
  const age = t.child_age;
  const last = age % 10;
  const lastTwo = age % 100;
  const word =
    lastTwo >= 11 && lastTwo <= 14
      ? "лет"
      : last === 1
        ? "год"
        : last >= 2 && last <= 4
          ? "года"
          : "лет";
  return `Ребёнок, ${age} ${word}`;
}
const isOpenTrial = (t: TrialRequest) =>
  t.status === "new" || t.status === "contacted";

export function TrialRequests() {
  useEffect(() => {
    void loadTrials();
  }, []);
  const load = trials.value;
  const all = valueOf(load) ?? [];
  const open = all.filter(isOpenTrial);
  const done = all.filter((t) => !isOpenTrial(t));
  const list = (items: TrialRequest[]) => (
    <div class="group">
      {items.map((t) => (
        <a
          key={t.id}
          class="row row--person"
          href={href(`players/trials/${t.id}`)}
        >
          <Avatar name={t.name} size={40} />
          <span class="row__main">
            <span class="trial-row__top">
              <span class="row__title">{t.name}</span>
              <span class="trial-row__when">{when(ms(t.created_at))}</span>
            </span>
            <span class="trial-row__bottom">
              <span class="row__sub">{trialWhom(t)}</span>
              {t.status === "new" ? (
                <span class="pill pill--clay-solid">Новая</span>
              ) : t.status === "contacted" ? (
                <span class="trial-row__mark">Связались</span>
              ) : null}
            </span>
          </span>
          <Icon name="chevronRight" class="row__chevron" />
        </a>
      ))}
    </div>
  );
  return (
    <SubPage title="Заявки на пробное" back="players">
      {load.state === "loading" ? (
        <div class="group" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <PersonSkeleton key={i} index={i} />
          ))}
        </div>
      ) : load.state === "failed" ? (
        <LoadFailed text={load.error} onRetry={loadTrials} />
      ) : (
        <>
          {!all.length && (
            <p class="admin-muted">
              Заявок пока нет. Они придут сюда с сайта клуба.
            </p>
          )}
          {open.length > 0 && list(open)}
          {done.length > 0 && (
            <>
              <SectionTitle>Обработанные</SectionTitle>
              {list(done)}
            </>
          )}
        </>
      )}
    </SubPage>
  );
}

export function TrialRequestPage({ id }: { id: string }) {
  const [waiting, setWaiting] = useState<string | null>(null);
  useEffect(() => {
    if (trials.value.state !== "loaded") void loadTrials();
  }, []);
  const request = valueOf(trials.value)?.find((t) => t.id === id);
  if (!request) {
    return (
      <SubPage title="Заявка" back="players/trials">
        {trials.value.state === "loaded" ? (
          <p class="admin-muted">Заявка удалена.</p>
        ) : (
          <Spinner large />
        )}
      </SubPage>
    );
  }
  const phone = formatPhone(request.phone);
  const field = (title: string, value: string) => (
    <div class="row admin-field">
      <span class="row__main">
        <span class="row__sub">{title}</span>
        <span class="row__title admin-selectable">{value}</span>
      </span>
    </div>
  );
  return (
    <SubPage title={request.name} back="players/trials" heading="">
      <div class="contact">
        <Avatar name={request.name} size={92} />
        <h2 class="contact__name">{request.name}</h2>
        <p class="contact__line admin-selectable">{phone}</p>
        <div class="contact__actions">
          <a class="contact__action" href={telLink(request.phone)}>
            <Icon name="phone" />
            <span>Позвонить</span>
          </a>
          <a class="contact__action" href={`sms:+${digits(request.phone)}`}>
            <Icon name="chat" />
            <span>Написать</span>
          </a>
          <button
            type="button"
            class="contact__action"
            onClick={async () => {
              if (await copyText(phone)) toast("Номер скопирован");
            }}
          >
            <Icon name="copy" />
            <span>Скопировать</span>
          </button>
        </div>
      </div>
      <SectionTitle>Заявка</SectionTitle>
      <div class="group">
        {field("Для кого", trialWhom(request))}
        {trialLevel(request.level) &&
          field("Уровень", trialLevel(request.level) as string)}
        {field("Площадка", request.base ?? "Не важно")}
        {request.preferred && field("Удобное время", request.preferred)}
        {request.comment && field("Комментарий", request.comment)}
        {field(
          "Отправлена",
          `${dayMonth(ms(request.created_at))}, ${time(ms(request.created_at))}`,
        )}
      </div>
      <SectionTitle>Статус</SectionTitle>
      <div class="group">
        {TRIAL_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            class="row"
            aria-pressed={status === request.status}
            onClick={async () => {
              if (status === request.status || waiting) return;
              setWaiting(status);
              await setTrialStatus(request.id, status);
              setWaiting(null);
            }}
          >
            <span class="row__main">
              <span class="row__title">{trialStatus(status)}</span>
            </span>
            {waiting === status ? (
              <Spinner />
            ) : (
              <Check on={status === request.status} />
            )}
          </button>
        ))}
      </div>
      <div class="group admin-gap-lg">
        <button
          type="button"
          class="row row--danger"
          onClick={async () => {
            if (
              !(await confirmBox(
                "Удалить заявку?",
                "Восстановить её будет нельзя.",
                "Удалить",
              ))
            )
              return;
            if (await deleteTrial(request.id))
              navigate("players/trials", { replace: true });
          }}
        >
          Удалить заявку
        </button>
      </div>
    </SubPage>
  );
}

// MARK: A player's card

/** A player from the club's side, as a contact in Telegram: who they are and ways to reach them, then their level,
 * groups, membership, trainings and payments. */
export function PlayerCard({ id, back }: { id: string; back: string }) {
  const [detail, setDetail] = useState<AdminPlayerDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [makeup, setMakeup] = useState<{
    session: AdminSession;
    all: AdminSession[];
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    const loaded = await playerDetail(id);
    if (loaded) setDetail(loaded);
    else setMissing(true);
  };
  useEffect(() => {
    setDetail(null);
    setMissing(false);
    void load();
    if (catalog.value.state === "failed") void loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Shown at once from what the club's lists already hold; the card's own answer fills in the rest.
  const known =
    valueOf(players.value)?.find((p) => p.id === id) ??
    valueOf(applicants.value)?.find((a) => a.id === id) ??
    valueOf(threads.value)?.find((t) => t.player.id === id)?.player;
  const person = detail?.profile ?? known;
  const name = person ? fullName(person) : "Игрок";
  const phone =
    person?.phone && !isBlankPhone(person.phone)
      ? formatPhone(person.phone)
      : null;

  const open = async (session: string, at: number) => {
    const context = await sessionContext(session, at);
    if (context)
      openSession(
        context.session,
        context.all,
        () => undefined,
        id,
        () => void load(),
      );
  };

  return (
    <SubPage title={name} back={back} heading="">
      <div class="contact">
        <Avatar
          name={name}
          path={
            detail?.profile.avatar_path ??
            (known as { avatar_path?: string | null } | undefined)?.avatar_path
          }
          size={92}
        />
        {person ? (
          <h2 class="contact__name">{name}</h2>
        ) : (
          <h2 class="contact__name" aria-hidden="true">
            <Skeleton width={180} height={22} />
          </h2>
        )}
        {person ? (
          <p class="contact__line admin-selectable">
            {[phone, person.email].filter(Boolean).map((part, i) => (
              <Fragment key={i}>
                {i > 0 && " · "}
                <span class="contact__part">{part}</span>
              </Fragment>
            ))}
          </p>
        ) : (
          <p class="contact__line" aria-hidden="true">
            <Skeleton width={220} height={14} />
          </p>
        )}
        <div class="contact__actions">
          {phone && (
            <a class="contact__action" href={telLink(phone)}>
              <Icon name="phone" />
              <span>Позвонить</span>
            </a>
          )}
          <a class="contact__action" href={href(`chats/${id}`)}>
            <Icon name="chat" />
            <span>Написать</span>
          </a>
          {person?.email && (
            <a class="contact__action" href={`mailto:${person.email}`}>
              <Icon name="mail" />
              <span>Почта</span>
            </a>
          )}
        </div>
      </div>
      {missing && !detail ? (
        <p class="admin-muted">Игрок не найден. Возможно, аккаунт удалён.</p>
      ) : (
        <div class="player-grid">
          <div class="player-grid__col">
            <SectionTitle>Уровень</SectionTitle>
            <div class="group">
              {detail ? (
                <button
                  type="button"
                  class="row admin-select"
                  aria-haspopup="listbox"
                  aria-label={`Уровень: ${levelTitle(detail.profile.level)}`}
                  onClick={(e) =>
                    openMenu(
                      e.currentTarget,
                      [
                        { value: null as string | null, title: "Не указан" },
                        ...LEVELS,
                      ].map((l) => ({
                        label: l.title,
                        checked: (detail.profile.level ?? null) === l.value,
                        run: async () => {
                          if ((detail.profile.level ?? null) === l.value)
                            return;
                          setDetail({
                            ...detail,
                            profile: { ...detail.profile, level: l.value },
                          });
                          await setLevel(id, l.value);
                          await load();
                        },
                      })),
                      "end",
                    )
                  }
                >
                  <span class="row__main">
                    <span
                      key={detail.profile.level ?? ""}
                      class={`row__title picker__value${detail.profile.level ? "" : " dim"}`}
                    >
                      {levelTitle(detail.profile.level)}
                    </span>
                  </span>
                  <Icon name="updown" class="row__chevron" />
                </button>
              ) : (
                <div class="row">
                  <Skeleton width={120} height={14} />
                </div>
              )}
            </div>
            <Membership
              player={id}
              memberOf={detail ? new Set(detail.groups.map((g) => g.id)) : null}
              onChange={load}
            />
          </div>
          <div class="player-grid__col">
            {detail ? (
              <>
                <PassSection
                  detail={detail}
                  onMakeup={async (s) =>
                    setMakeup(await sessionContext(s.id, ms(s.starts_at)))
                  }
                />
                <Upcoming
                  sessions={detail.schedule.sessions}
                  onOpen={(s, at) => void open(s, at)}
                />
                <SectionTitle>Оплаты</SectionTitle>
                <div class="group">
                  {!detail.payments.length && (
                    <div class="row">
                      <span class="row__main dim">Нет оплат</span>
                    </div>
                  )}
                  {detail.payments.map((p: Payment) => (
                    <PaymentLine
                      key={p.id}
                      amount={p.amount}
                      status={p.status}
                      date={ms(p.paid_at ?? p.created_at)}
                      method={p.method}
                      reportedAt={p.reported_at ? ms(p.reported_at) : null}
                      onConfirm={async (method) => {
                        setDetail({
                          ...detail,
                          payments: detail.payments.map((x) =>
                            x.id === p.id
                              ? {
                                  ...x,
                                  status: "succeeded",
                                  method,
                                  paid_at: new Date().toISOString(),
                                }
                              : x,
                          ),
                        });
                        await confirmed(p.id, method);
                        await load();
                      }}
                    />
                  ))}
                </div>
              </>
            ) : (
              ["Абонемент", "Ближайшие занятия", "Оплаты"].map((title) => (
                <div key={title}>
                  <SectionTitle>{title}</SectionTitle>
                  <div class="group">
                    {[170, 200].map((w) => (
                      <div key={w} class="row">
                        <Skeleton width={w} height={14} />
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {detail && detail.profile.role !== "admin" && (
        <div class="group admin-gap-lg">
          <button
            type="button"
            class="row row--danger"
            onClick={() => setDeleting(true)}
          >
            Удалить аккаунт игрока
          </button>
        </div>
      )}
      {deleting && (
        <DeletePlayerSheet
          id={id}
          name={name}
          after={PLAYER_LISTS.includes(back) ? back : "players/all"}
          onClose={() => setDeleting(false)}
        />
      )}
      {makeup && detail && (
        <MakeupSheet
          person={{
            id,
            first_name: detail.profile.first_name,
            last_name: detail.profile.last_name,
            phone: detail.profile.phone,
            status: (detail.schedule.sessions.find(
              (s) => s.id === makeup.session.id,
            )?.status ?? null) as RosterPerson["status"],
          }}
          source={makeup.session}
          all={makeup.all}
          onClose={() => setMakeup(null)}
          onDone={() => void load()}
        />
      )}
    </SubPage>
  );
}

const PLAYER_LISTS = [
  "players",
  "players/all",
  "players/waiting",
  "players/payments",
];

/**
 * «Удалить аккаунт игрока», as the site's «Удаление аккаунта» page promises: the club deletes it on a letter from the
 * account's address. An optional ground goes to the deletion log; then back to the list the card was opened from.
 */
function DeletePlayerSheet({
  id,
  name,
  after,
  onClose,
}: {
  id: string;
  name: string;
  after: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A second tap while the first is on its way does nothing.
  const inFlight = useRef(false);
  const remove = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await deletePlayer(id, reason);
      navigate(after, { replace: true });
      toast("Аккаунт удалён");
    } catch (e) {
      const failure = toApiError(e);
      setError(
        failure.code === "not_found"
          ? "Игрок не найден: возможно, аккаунт уже удалён. Обновите список игроков."
          : failure.code === "forbidden"
            ? "Удалять аккаунты игроков может только администратор клуба."
            : failure.message,
      );
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Удалить аккаунт"
      onClose={onClose}
      footer={
        <DeletePlayerActions busy={busy} onDelete={() => void remove()} />
      }
    >
      <p class="delete-player__who">{name}</p>
      <p class="delete-player__text">
        Профиль, абонементы, посещения, переписка, фото и файлы игрока будут
        удалены. Это нельзя отменить.
      </p>
      <SectionTitle>Основание</SectionTitle>
      <div class="fields">
        <div class="field">
          <textarea
            autoComplete="off"
            rows={2}
            aria-label="Основание"
            placeholder="Необязательно: например, «Письмо от 04.12 с почты аккаунта»"
            value={reason}
            maxLength={300}
            disabled={busy}
            onInput={(e) =>
              setReason((e.currentTarget as HTMLTextAreaElement).value)
            }
          />
        </div>
      </div>
      <p class="admin-foot">
        Запишется в журнал уничтожения персональных данных.
      </p>
      {error && (
        <p class="notice notice--error" role="alert">
          {error}
        </p>
      )}
    </Sheet>
  );
}

function DeletePlayerActions({
  busy,
  onDelete,
}: {
  busy: boolean;
  onDelete: () => void;
}) {
  const sheet = useSheet();
  return (
    <div class="decide">
      <Button kind="glass" disabled={busy} onClick={sheet.dismiss}>
        Отмена
      </Button>
      <Button kind="danger" busy={busy} onClick={onDelete}>
        Удалить
      </Button>
    </div>
  );
}

/** The player's groups on their card: a tap marks or unmarks at once while the server is asked. */
function Membership({
  player,
  memberOf,
  onChange,
}: {
  player: string;
  memberOf: Set<string> | null;
  onChange: () => Promise<void>;
}) {
  const groups = valueOf(catalog.value)?.groups ?? [];
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [waiting, setWaiting] = useState<string | null>(null);
  useEffect(() => setShown({}), [memberOf]);
  const isMember = (g: string) => shown[g] ?? memberOf?.has(g) ?? false;
  const none = memberOf !== null && groups.every((g) => !isMember(g.id));
  return (
    <>
      <SectionTitle>{none ? "Добавить в группу" : "Группы"}</SectionTitle>
      <div class="group">
        {!groups.length && (
          <div class="row">
            <span class="row__main dim">Нет групп</span>
          </div>
        )}
        {groups.map((g) => {
          const member = isMember(g.id);
          const known = memberOf?.has(g.id) ?? false;
          const count =
            (g.members ?? 0) +
            (member && !known ? 1 : !member && known ? -1 : 0);
          const full = (g.members ?? 0) >= g.capacity;
          return (
            <button
              key={g.id}
              type="button"
              class="row"
              aria-pressed={member}
              disabled={waiting !== null || memberOf === null}
              onClick={async () => {
                const next = !member;
                if (next && full) {
                  const answer = await alertBox(
                    "Добавить сверх мест?",
                    `В группе «${g.title}» ${g.members ?? g.capacity} из ${g.capacity}, будет ${(g.members ?? g.capacity) + 1} из ${g.capacity}.`,
                    [
                      { label: "Отмена", role: "cancel" },
                      { label: "Добавить", role: "default" },
                    ],
                  );
                  if (answer !== 1) return;
                }
                setShown({ ...shown, [g.id]: next });
                setWaiting(g.id);
                const done = await setMember(g.id, player, next);
                if (!done) setShown((s) => ({ ...s, [g.id]: !next }));
                await onChange();
                setWaiting(null);
              }}
            >
              <span class="row__main">
                <span class="row__title">{g.title}</span>
                <span class="row__sub">
                  {slotText(g.weekday, g.starts_at)} · {count}/{g.capacity}
                </span>
              </span>
              {waiting === g.id ? (
                <Spinner />
              ) : memberOf === null ? null : (
                <Check on={member} />
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The membership as the club needs it: paid to when, how often, what is left this month, make-ups still owed. */
function PassSection({
  detail,
  onMakeup,
}: {
  detail: AdminPlayerDetail;
  onMakeup: (s: ScheduleSession) => void;
}) {
  const now = Date.now();
  const thisMonth = monthStart(now);
  const nextMonth = monthStart(addDays(thisMonth, 40));
  const paid = detail.schedule.paid_months
    .map((m) => ({ month: ms(m.month), frequency: m.frequency }))
    .filter((m) => m.month >= thisMonth)
    .sort((a, b) => a.month - b.month);
  const frequency = detail.schedule.paid_months
    .filter((m) => monthStart(ms(m.month)) === thisMonth)
    .map((m) => m.frequency);
  const left = detail.schedule.sessions.filter(
    (s) =>
      ms(s.starts_at) > now &&
      ms(s.starts_at) < nextMonth &&
      !s.status &&
      !s.club_cancelled,
  ).length;
  const owed = detail.schedule.sessions
    .filter(
      (s) =>
        s.status === "cancelled_with_makeup" || s.status === "makeup_declined",
    )
    .sort((a, b) => ms(a.starts_at) - ms(b.starts_at));
  const last = paid[paid.length - 1];
  const line = (title: string, value: string) => (
    <div class="row">
      <span class="row__main">
        <span class="row__title">{title}</span>
      </span>
      <span class="row__value">{value}</span>
    </div>
  );
  return (
    <>
      <SectionTitle>Абонемент</SectionTitle>
      <div class="group">
        {line(
          "Оплачен по",
          last
            ? dayMonth(addDays(monthStart(addDays(last.month, 40)), -1))
            : "не оплачен",
        )}
        {frequency.length > 0 &&
          line("Занятий в неделю", String(Math.max(...frequency)))}
        {line("Осталось в этом месяце", String(left))}
        {owed.map((s) => (
          <div key={s.id} class="row">
            <span class="row__main">
              <span class="row__title">
                Отработка за {dayMonth(ms(s.starts_at))}
              </span>
              <span class="row__sub">
                {s.status === "makeup_declined"
                  ? "Даты не подошли"
                  : "Ещё не записан"}
              </span>
            </span>
            <button
              type="button"
              class="btn btn--glass btn--xs"
              onClick={() => onMakeup(s)}
            >
              Записать
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

/** The next trainings of the player, with the make-ups and replacements they moved to on their own days. */
function Upcoming({
  sessions,
  onOpen,
}: {
  sessions: ScheduleSession[];
  onOpen: (session: string, at: number) => void;
}) {
  const entries: {
    key: string;
    session: string;
    at: number;
    label: string | null;
  }[] = [];
  for (const s of sessions) {
    const label = s.status
      ? ((
          {
            cancelled_with_makeup: "Отмена с отработкой",
            cancelled_late: "Отмена со списанием",
            makeup_booked: "Перенос на отработку",
            makeup_declined: "Отказ от отработки",
            replacement_accepted: "Выбрана замена",
            replacement_declined: "Отказ от замены",
            awaiting_replacement: "Ждёт другие даты",
            no_show: "Не пришёл",
          } as Record<string, string>
        )[s.status] ?? null)
      : s.club_cancelled
        ? "Отменено клубом"
        : null;
    entries.push({ key: s.id, session: s.id, at: ms(s.starts_at), label });
    if (
      s.target &&
      (s.status === "makeup_booked" || s.status === "replacement_accepted")
    ) {
      entries.push({
        key: `${s.id}-${s.target.id}`,
        session: s.target.id,
        at: ms(s.target.starts_at),
        label: `${s.status === "makeup_booked" ? "Отработка" : "Замена"} за ${dayMonth(ms(s.starts_at))}`,
      });
    }
  }
  const upcoming = entries
    .filter((e) => e.at > Date.now())
    .sort((a, b) => a.at - b.at)
    .slice(0, 6);
  return (
    <>
      <SectionTitle>Ближайшие занятия</SectionTitle>
      <div class="group">
        {!upcoming.length && (
          <div class="row">
            <span class="row__main dim">Нет занятий</span>
          </div>
        )}
        {upcoming.map((e) => (
          <button
            key={e.key}
            type="button"
            class="row"
            onClick={() => onOpen(e.session, e.at)}
          >
            <span class="row__main">
              <span class="row__title">
                {capitalized(dayText(e.at))}, {time(e.at)}
              </span>
            </span>
            {e.label && (
              <span class="row__value admin-upcoming__label">{e.label}</span>
            )}
            <Icon name="chevronRight" class="row__chevron" />
          </button>
        ))}
      </div>
    </>
  );
}

// MARK: Frequency requests

const requestName = (r: AdminFrequencyRequest) =>
  (r.player_name ?? "").trim() || "Игрок";
const requestAt = (r: AdminFrequencyRequest) =>
  ms(r.decided_at ?? r.updated_at ?? r.created_at);
const requestStatus = (raw: string, short = false) =>
  ({
    done: "Сделано",
    declined: "Отклонён",
    cancelled: short ? "Отменён" : "Отменён игроком",
  })[raw] ?? "Ждёт ответа";
const change = (r: AdminFrequencyRequest) => `${r.from} → ${timesAWeek(r.to)}`;

/** The players' requests to train more or less often: open first, with the same badge as new trial requests. */
export function FrequencyRequests() {
  useEffect(() => {
    void loadFrequencyRequests();
  }, []);
  const load = frequencyRequests.value;
  const all = valueOf(load) ?? [];
  const open = all.filter((r) => r.status === "pending");
  const done = all.filter((r) => r.status !== "pending");
  const list = (items: AdminFrequencyRequest[]) => (
    <div class="group">
      {items.map((r) => (
        <a
          key={r.id}
          class="row row--person"
          href={href(`players/frequency/${r.id}`)}
        >
          <Avatar name={requestName(r)} size={40} />
          <span class="row__main">
            <span class="trial-row__top">
              <span class="row__title">{requestName(r)}</span>
              <span class="trial-row__when">
                {when(r.status === "pending" ? ms(r.created_at) : requestAt(r))}
              </span>
            </span>
            <span class="trial-row__bottom">
              <span class="row__sub tabular">{change(r)}</span>
              {r.status === "pending" ? (
                <span class="pill pill--clay-solid">Новый</span>
              ) : (
                <span class="trial-row__mark">
                  {requestStatus(r.status, true)}
                </span>
              )}
            </span>
          </span>
          <Icon name="chevronRight" class="row__chevron" />
        </a>
      ))}
    </div>
  );
  return (
    <SubPage title="Смена частоты" back="players">
      {load.state === "loading" ? (
        <div class="group" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <PersonSkeleton key={i} index={i} />
          ))}
        </div>
      ) : load.state === "failed" ? (
        <LoadFailed text={load.error} onRetry={loadFrequencyRequests} />
      ) : (
        <>
          {!all.length && (
            <p class="admin-muted">
              Запросов пока нет. Они появятся, когда игрок попросит заниматься
              чаще или реже.
            </p>
          )}
          {open.length > 0 && list(open)}
          {done.length > 0 && (
            <>
              <SectionTitle>Обработанные</SectionTitle>
              {list(done)}
            </>
          )}
        </>
      )}
    </SubPage>
  );
}

export function FrequencyRequestPage({ id }: { id: string }) {
  const [reply, setReply] = useState("");
  const [waiting, setWaiting] = useState<"done" | "declined" | null>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    if (frequencyRequests.value.state !== "loaded")
      void loadFrequencyRequests();
  }, []);
  const request = valueOf(frequencyRequests.value)?.find((r) => r.id === id);
  if (!request) {
    return (
      <SubPage title="Запрос" back="players/frequency">
        {frequencyRequests.value.state === "loaded" ? (
          <p class="admin-muted">Запрос не найден.</p>
        ) : (
          <Spinner large />
        )}
      </SubPage>
    );
  }
  const name = requestName(request);
  const open = request.status === "pending";
  const field = (title: string, value: string) => (
    <div class="row admin-field">
      <span class="row__main">
        <span class="row__sub">{title}</span>
        <span class="row__title">{value}</span>
      </span>
    </div>
  );
  const decide = async (status: "done" | "declined") => {
    if (inFlight.current) return;
    inFlight.current = true;
    setWaiting(status);
    const done = await decideFrequencyRequest(request.id, status, reply);
    inFlight.current = false;
    setWaiting(null);
    if (done)
      toast(status === "done" ? "Отмечено: сделано" : "Запрос отклонён");
  };
  return (
    <SubPage title={name} back="players/frequency">
      <div class="group">
        {field("Было", timesAWeek(request.from))}
        {open &&
          request.current != null &&
          request.current !== request.from &&
          field("Сейчас", timesAWeek(request.current))}
        {field("Просит", timesAWeek(request.to))}
        {field(
          "Отправлен",
          `${dayMonth(ms(request.created_at))}, ${time(ms(request.created_at))}`,
        )}
        {!open &&
          field(
            "Статус",
            `${requestStatus(request.status)} · ${dayMonth(requestAt(request))}`,
          )}
        {!open && request.reply && field("Ответ клуба", request.reply)}
      </div>
      <div class="group admin-gap">
        <a class="row row--link" href={href(`players/${request.player_id}`)}>
          <span class="row__icon">
            <Icon name="person" />
          </span>
          <span class="row__main">
            <span class="row__title">Карточка игрока</span>
            <span class="row__sub">Группы меняются там</span>
          </span>
          <Icon name="chevronRight" class="row__chevron" />
        </a>
      </div>
      {open && (
        <>
          <SectionTitle>Ответ игроку</SectionTitle>
          <div class="fields">
            <div class="field">
              <textarea
                autoComplete="off"
                rows={3}
                placeholder="Необязательно: группа, время или причина"
                value={reply}
                maxLength={500}
                disabled={!!waiting}
                onInput={(e) =>
                  setReply((e.currentTarget as HTMLTextAreaElement).value)
                }
              />
            </div>
          </div>
          <p class="admin-foot">
            Игрок получит уведомление. Группы поменяйте в карточке игрока, затем
            отметьте «Сделано».
          </p>
          <div class="decide">
            <Button
              kind="glass"
              busy={waiting === "declined"}
              disabled={!!waiting}
              onClick={() => void decide("declined")}
            >
              Отклонить
            </Button>
            <Button
              busy={waiting === "done"}
              disabled={!!waiting}
              onClick={() => void decide("done")}
            >
              Сделано
            </Button>
          </div>
        </>
      )}
    </SubPage>
  );
}
