import { useEffect, useState } from 'preact/hooks';
import { secondStepPassed } from '../../lib/auth';
import { messageOf } from '../../lib/errors';
import { formatPhone, isBlankPhone, normalizePhone } from '../../lib/format';
import { fullName, type TransferDetails } from '../../lib/models';
import { ms } from '../../lib/moscow';
import { clubPrefs, pushState, refreshPush, setClubPrefs, type ClubPrefs } from '../../lib/push';
import { rpc } from '../../lib/backend';
import { standalone } from '../../lib/refresh';
import { confirmPayment, loadPayments, payments, saveTransferDetails, valueOf } from '../../state/admin';
import { Row, Skeleton, Toggle } from '../../ui/kit';
import { toast } from '../../ui/overlays';
import { Page } from '../../ui/shell';
import { InstallSection, PrivacySection, ProfileFields, ProfileHeader, SignOutSection } from '../shared/Account';
import { BrowserPushRow } from '../player/SettingsScreen';
import { Empty, LinkRow, LoadFailed, PaymentLine, PersonSkeleton, SectionTitle, SubPage } from './parts';

/** The club's settings, as the app's: who is signed in, then what the club sets up and looks back on. */
export function AdminSettingsRoot() {
  return (
    <Page wall="club" documentTitle="Настройки">
      {/* The name under the photo heads the page on screen; the page itself is still «Настройки» to a screen reader. */}
      <h1 class="sr-only">Настройки</h1>
      <ProfileHeader />
      <ProfileFields />
      <SecondStepSection />
      <section class="section">
        <div class="group">
          <LinkRow to="settings/groups" icon="people" title="Группы и корты" />
        </div>
        <div class="group">
          <LinkRow to="settings/payments" icon="ruble" title="История оплат" />
          <LinkRow to="settings/transfer" icon="transfer" title="Реквизиты для перевода" />
        </div>
        <div class="group">
          <LinkRow to="settings/notifications" icon="bell" title="Уведомления" />
        </div>
      </section>
      <InstallSection />
      <PrivacySection club />
      <SignOutSection />
    </Page>
  );
}

/** The second step of sign-in, on for the club's administrator: said here, not turned off from here. */
function SecondStepSection() {
  if (!secondStepPassed.value) return null;
  return (
    <section class="section">
      <div class="group">
        <Row icon="shield" title="Двухфакторный вход включён" />
      </div>
    </section>
  );
}

/** Every bill, newest first: the ones still waiting with their mark, then what has been paid and how. */
export function PaymentsHistory() {
  useEffect(() => {
    void loadPayments();
  }, []);
  const load = payments.value;
  const all = valueOf(load) ?? [];
  const pending = all.filter((p) => p.status === 'pending');
  const done = all.filter((p) => p.status !== 'pending');
  const rows = (list: typeof all) => (
    <div class="group">
      {list.map((p) => (
        <PaymentLine
          key={p.id}
          title={fullName(p.player)}
          amount={p.amount}
          status={p.status}
          date={ms(p.paid_at ?? p.created_at)}
          method={p.method}
          reportedAt={p.reported_at ? ms(p.reported_at) : null}
          onConfirm={async (method) => {
            if (await confirmPayment(p.id, method)) toast('Оплата отмечена');
          }}
        />
      ))}
    </div>
  );
  return (
    <SubPage title="История оплат" back="settings">
      {load.state === 'loading' ? (
        <div class="group">
          {[0, 1, 2, 3].map((i) => (
            <PersonSkeleton key={i} index={i} />
          ))}
        </div>
      ) : load.state === 'failed' ? (
        <LoadFailed text={load.error} onRetry={loadPayments} />
      ) : !all.length ? (
        <Empty icon="ruble" title="Нет оплат" text="Счета игроков появятся здесь." />
      ) : (
        <>
          {pending.length > 0 && (
            <>
              <SectionTitle>Ждут оплаты</SectionTitle>
              {rows(pending)}
            </>
          )}
          {done.length > 0 && (
            <>
              <SectionTitle>Оплачено</SectionTitle>
              {rows(done)}
            </>
          )}
        </>
      )}
    </SubPage>
  );
}

let cachedDetails: TransferDetails | null = null;

/** Where players send a transfer: the number for SBP, the banks it reaches and the name the bank shows them. */
export function TransferDetailsPage() {
  const [saved, setSaved] = useState<TransferDetails | null>(cachedDetails);
  const [phone, setPhone] = useState(cachedDetails ? formatPhone(cachedDetails.phone) : '');
  const [banks, setBanks] = useState(cachedDetails?.banks ?? '');
  const [recipient, setRecipient] = useState(cachedDetails?.recipient ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const current: TransferDetails = {
    phone: phone.trim() ? (normalizePhone(phone) ?? phone.trim()) : '',
    banks: banks.trim(),
    recipient: recipient.trim(),
  };
  // The number compared as digits: one kept written out («+7 909 943-88-88») is not a change just by being shown.
  const savedPhone = saved ? (normalizePhone(saved.phone) ?? saved.phone.trim()) : '';
  const changed = !!saved && (current.phone !== savedPhone || current.banks !== saved.banks || current.recipient !== saved.recipient);
  const phoneOk = !phone.trim() || normalizePhone(phone) !== null;
  const canSave = changed && phoneOk && !saving;

  const show = (details: TransferDetails) => {
    cachedDetails = details;
    setSaved(details);
    setPhone(isBlankPhone(details.phone) ? '' : formatPhone(details.phone));
    setBanks(details.banks);
    setRecipient(details.recipient);
  };

  useEffect(() => {
    let live = true;
    rpc<TransferDetails>('tennis_transfer_details')
      .then((details) => {
        // What the club is typing is never overwritten by a late answer.
        if (live && (!cachedDetails || !changed)) show(details);
      })
      .catch(() => live && !cachedDetails && setError('Не удалось загрузить реквизиты. Проверьте интернет.'));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      show(await saveTransferDetails(current));
      toast('Реквизиты сохранены');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const loading = !saved && !error;
  const field = (label: string, value: string, set: (v: string) => void, placeholder: string, width: number, type: 'tel' | 'text' = 'text') => (
    <label class="field field--labeled field--end">
      <span>{label}</span>
      {loading ? (
        <span class="field__skeleton">
          <Skeleton width={width} height={14} />
        </span>
      ) : (
        <input
          type={type as 'text'}
          value={value}
          placeholder={placeholder}
          inputMode={type === 'tel' ? 'tel' : undefined}
          // The club's number for transfers, not the administrator's own: the browser must not fill in theirs.
          autoComplete="off"
          enterKeyHint="done"
          onInput={(e) => {
            const raw = (e.currentTarget as HTMLInputElement).value;
            set(type === 'tel' ? formatPhone(raw) : raw);
          }}
        />
      )}
    </label>
  );

  return (
    <SubPage
      title="Реквизиты"
      back="settings"
      actions={
        <button type="button" class={`capsule${canSave ? ' capsule--clay' : ''}`} disabled={!canSave} onClick={() => void save()}>
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      }
    >
      <SectionTitle>Перевод по СБП</SectionTitle>
      {/* Enter in a field saves, as «Сохранить» does. */}
      <form
        class="fields fields--plate"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) void save();
        }}
      >
        {field('Номер', phone, setPhone, '+7 900 000-00-00', 130, 'tel')}
        {field('Банки', banks, setBanks, 'Яндекс Банк, Озон Банк', 150)}
        {field('Получатель', recipient, setRecipient, 'Иван П.', 80)}
        <button type="submit" hidden tabIndex={-1} />
      </form>
      {error ? (
        <p class="admin-foot admin-foot--warn">{error}</p>
      ) : (
        <p class="admin-foot">Игроки видят это в счёте. Получатель — как его показывает банк при переводе, чтобы игрок проверил, что переводит клубу.</p>
      )}
      {!phoneOk && <p class="admin-foot admin-foot--warn">Проверьте номер: нужен российский номер из 11 цифр.</p>}
    </SubPage>
  );
}

/** This browser's notifications and what the club hears about, as the app's «Уведомления и звуки». */
export function AdminNotifications() {
  const [prefs, setPrefs] = useState<ClubPrefs>(clubPrefs);
  useEffect(() => {
    void refreshPush(true);
  }, []);
  const state = pushState.value;
  const set = (key: keyof ClubPrefs, on: boolean) => {
    const next = { ...prefs, [key]: on };
    setPrefs(next);
    void setClubPrefs(next);
  };
  const toggle = (key: keyof ClubPrefs, title: string) => (
    <Row title={title} end={<Toggle label={title} checked={prefs[key]} disabled={state !== 'on'} onChange={(on) => set(key, on)} />} />
  );
  return (
    <SubPage title="Уведомления" back="settings">
      <div class="group">
        <BrowserPushRow isClub />
      </div>
      {state !== 'unsupported' && state !== 'needs-install' && (
        <>
          <SectionTitle>Чаты</SectionTitle>
          <div class="group">{toggle('messages', 'Сообщения игроков')}</div>
          <SectionTitle>Игроки</SectionTitle>
          <div class="group">
            {toggle('newPlayers', 'Новые игроки')}
            {toggle('payments', 'Оплаты и счета')}
          </div>
          <SectionTitle>Расписание</SectionTitle>
          <div class="group">{toggle('cancellations', 'Отмены и отработки')}</div>
          {state !== 'on' && <p class="admin-foot">Включите уведомления {standalone() ? 'на этом устройстве' : 'в этом браузере'}, чтобы выбрать, о чём они будут.</p>}
        </>
      )}
    </SubPage>
  );
}

