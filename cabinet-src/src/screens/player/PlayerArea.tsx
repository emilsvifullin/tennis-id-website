import { useEffect } from 'preact/hooks';
import { userId } from '../../lib/auth';
import { useWide } from '../../lib/hooks';
import { refreshPush } from '../../lib/push';
import { navigate, route } from '../../lib/router';
import { needsPayment, profile } from '../../state/cabinet';
import { closePlayerChat, openPlayerChat, playerUnread } from '../../state/chat';
import { fullName } from '../../lib/models';
import { AppShell, type Tab } from '../../ui/shell';
import { MembershipScreen } from './MembershipScreen';
import { CheckoutScreen, TransferScreen, openCheckout } from './PaymentScreens';
import { PlayerChatsTab } from './PlayerChatScreen';
import { ScheduleScreen } from './ScheduleScreen';
import { SettingsScreen } from './SettingsScreen';
import { TrainingHost } from './TrainingSheet';

/** Offered once a visit, as the app opens the checkout by itself when the next training is not paid for. */
let offeredPayment = false;

/** The player's cabinet: the app's four tabs, and the payment pages over them. */
export function PlayerArea() {
  const me = profile.value;
  const wide = useWide();
  const [section = 'schedule'] = route.value.parts;

  useEffect(() => {
    if (userId.value) openPlayerChat(userId.value);
    // This browser's subscription goes to the account now signed in, renewed if it was made for an older key.
    void refreshPush(false);
    return () => closePlayerChat();
  }, []);

  const owes = needsPayment.value;
  useEffect(() => {
    if (owes && !offeredPayment) {
      offeredPayment = true;
      void openCheckout(true);
    }
  }, [owes]);

  if (section === 'pay') {
    return route.value.parts[1] === 'bill' ? <TransferScreen /> : <CheckoutScreen />;
  }

  const tabs: Tab[] = [
    { id: 'schedule', label: 'Расписание', icon: 'calendar' },
    { id: 'membership', label: 'Абонемент', icon: 'card' },
    { id: 'chat', label: 'Чаты', icon: 'chat', badge: playerUnread.value },
    { id: 'settings', label: 'Настройки', icon: 'gear' },
  ];
  const active = tabs.some((t) => t.id === section) ? section : 'schedule';
  if (active !== section) queueMicrotask(() => navigate('schedule', { replace: true }));

  return (
    <AppShell tabs={tabs} active={active} me={me ? { name: fullName(me), avatar: me.avatar_path, email: me.email } : undefined} chat={active === 'chat' && (wide || route.value.parts[1] === 'support')}>
      {active === 'schedule' && <ScheduleScreen />}
      {active === 'membership' && <MembershipScreen />}
      {active === 'chat' && <PlayerChatsTab />}
      {active === 'settings' && <SettingsScreen />}
      <TrainingHost />
    </AppShell>
  );
}
