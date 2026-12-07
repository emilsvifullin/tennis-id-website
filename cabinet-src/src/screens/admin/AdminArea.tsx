import { useEffect } from 'preact/hooks';
import { useWide } from '../../lib/hooks';
import { fullName } from '../../lib/models';
import { refreshPush } from '../../lib/push';
import { onRefresh } from '../../lib/refresh';
import { navigate, route } from '../../lib/router';
import { newTrials, openFrequencyRequests, pendingPayments, refreshAdmin, startAdmin, stopAdmin, unreadThreads } from '../../state/admin';
import { profile } from '../../state/cabinet';
import { AppShell, type Tab } from '../../ui/shell';
import { AdminChats } from './AdminChats';
import { CommandHost, toggleCommand, useCommandKey } from './Command';
import { GroupPage, GroupsPage } from './AdminGroups';
import { AllPlayers, FrequencyRequestPage, FrequencyRequests, PendingPayments, PlayerCard, PlayersRoot, TrialRequestPage, TrialRequests, WaitingList } from './AdminPlayers';
import { AdminSchedule } from './AdminSchedule';
import { SessionHost } from './AdminSession';
import { AdminNotifications, AdminSettingsRoot, PaymentsHistory, TransferDetailsPage } from './AdminSettings';
import { AuthenticatorPage } from './Authenticator';
import '../../styles/admin.css';

/**
 * The club's cabinet, as the app's `AdminAreaView`: four tabs in the order a working day goes — who trains when,
 * the people, their messages, the club's setup — with each tab's pages pushed over it.
 *
 * #/schedule
 * #/players · /all · /waiting · /payments · /trials · /trials/<id> · /frequency · /frequency/<id> · /<player>
 * #/chats · /<player>
 * #/settings · /groups · /groups/<id> · /payments · /transfer · /notifications
 */
export function AdminArea() {
  const me = profile.value;
  const wide = useWide();
  const [section = 'schedule', sub, third] = route.value.parts;

  useCommandKey();
  useEffect(() => {
    startAdmin();
    void refreshPush(true);
    const off = onRefresh(refreshAdmin);
    return () => {
      off();
      stopAdmin();
    };
  }, []);

  const tabs: Tab[] = [
    { id: 'schedule', label: 'Расписание', icon: 'calendar' },
    { id: 'players', label: 'Игроки', icon: 'people', badge: pendingPayments.value + newTrials.value + openFrequencyRequests.value, badgeLabel: 'ждут ответа' },
    { id: 'chats', label: 'Чаты', icon: 'chat', badge: unreadThreads.value },
    { id: 'settings', label: 'Настройки', icon: 'gear' },
  ];
  const active = tabs.some((t) => t.id === section) ? section : 'schedule';
  if (active !== section) queueMicrotask(() => navigate('schedule', { replace: true }));

  let content;
  switch (active) {
    case 'players':
      if (!sub) content = <PlayersRoot />;
      else if (sub === 'all') content = <AllPlayers />;
      else if (sub === 'waiting') content = <WaitingList />;
      else if (sub === 'payments') content = <PendingPayments />;
      else if (sub === 'trials') content = third ? <TrialRequestPage id={third} /> : <TrialRequests />;
      else if (sub === 'frequency') content = third ? <FrequencyRequestPage key={third} id={third} /> : <FrequencyRequests />;
      else content = <PlayerCard key={sub} id={sub} back={backFrom()} />;
      break;
    case 'chats':
      content = <AdminChats open={sub ?? null} />;
      break;
    case 'settings':
      if (!sub) content = <AdminSettingsRoot />;
      else if (sub === 'groups') content = third ? <GroupPage key={third} id={third} /> : <GroupsPage />;
      else if (sub === 'payments') content = <PaymentsHistory />;
      else if (sub === 'transfer') content = <TransferDetailsPage />;
      else if (sub === 'notifications') content = <AdminNotifications />;
      else if (sub === 'authenticator') content = <AuthenticatorPage />;
      else content = <AdminSettingsRoot />;
      break;
    default:
      content = <AdminSchedule />;
  }

  return (
    <AppShell
      tabs={tabs}
      active={active}
      role="Администратор"
      me={me ? { name: fullName(me, 'Администратор'), avatar: me.avatar_path, email: me.email } : undefined}
      chat={active === 'chats' && (wide || !!sub)}
      onSearch={toggleCommand}
    >
      {content}
      <SessionHost />
      <CommandHost />
    </AppShell>
  );
}

/** Where a player's card goes back to: the page it was opened from, as a navigation stack would. */
let lastList = 'players/all';
function backFrom(): string {
  return lastList;
}
route.subscribe((r) => {
  const [section, sub] = r.parts;
  if (section === 'players' && sub && ['all', 'waiting', 'payments'].includes(sub)) lastList = `players/${sub}`;
  else if (section === 'players' && sub === 'frequency') lastList = r.parts.join('/');
  else if (section === 'players' && !sub) lastList = 'players';
  else if (section === 'settings' && sub === 'groups') lastList = r.parts.join('/');
  else if (section === 'chats' && sub) lastList = `chats/${sub}`;
  else if (section === 'schedule') lastList = 'schedule';
});
