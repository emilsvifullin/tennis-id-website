import { useEffect, useState } from 'preact/hooks';
import { messageOf } from '../../lib/errors';
import type { Profile } from '../../lib/models';
import { disablePush, enablePush, isIOS, pushState, refreshPush } from '../../lib/push';
import { standalone } from '../../lib/refresh';
import { profile, saveSettings } from '../../state/cabinet';
import { Row, Toggle } from '../../ui/kit';
import { infoBox } from '../../ui/overlays';
import { Page } from '../../ui/shell';
import { InstallSection, PrivacySection, ProfileFields, ProfileHeader, SignOutSection } from '../shared/Account';

/** «Настройки», as the app's profile tab: the photo and the name, notifications, privacy, signing out. */
export function SettingsScreen() {
  return (
    <Page title="Настройки" wall="profile">
      <ProfileHeader />
      <ProfileFields />
      <NotificationsSection />
      <InstallSection />
      <PrivacySection />
      <SignOutSection />
    </Page>
  );
}

type Switch = 'notify_support' | 'notify_subscription' | 'notify_trainings';

/** This browser's notifications, and what the club writes about: the switches are the account's, as in the app. */
export function NotificationsSection() {
  const me = profile.value;
  const [saving, setSaving] = useState<Switch | null>(null);
  useEffect(() => {
    void refreshPush(false);
  }, []);
  if (!me) return null;
  const state = pushState.value;

  const toggle = async (key: Switch, on: boolean) => {
    setSaving(key);
    const before = profile.value;
    profile.value = { ...(before as Profile), [key]: on };
    try {
      await saveSettings({ [key]: on });
    } catch (error) {
      profile.value = before;
      void infoBox('Не удалось сохранить', messageOf(error));
    } finally {
      setSaving(null);
    }
  };

  return (
    <section class="section" aria-labelledby="notify-title">
      <h2 class="group__title" id="notify-title">
        Уведомления
      </h2>
      <div class="group">
        <BrowserPushRow isClub={false} />
      </div>
      {state !== 'unsupported' && state !== 'needs-install' && (
        <>
          <h3 class="group__title">Клуб</h3>
          <div class="group">
            <Row title="Сообщения клуба" end={<Toggle label="Сообщения клуба" checked={me.notify_support} disabled={saving === 'notify_support'} onChange={(on) => void toggle('notify_support', on)} />} />
            <Row
              title="Абонемент и оплата"
              end={<Toggle label="Абонемент и оплата" checked={me.notify_subscription} disabled={saving === 'notify_subscription'} onChange={(on) => void toggle('notify_subscription', on)} />}
            />
          </div>
          <h3 class="group__title">Тренировки</h3>
          <div class="group">
            <Row
              title="Изменения и отмены"
              end={<Toggle label="Изменения и отмены" checked={me.notify_trainings} disabled={saving === 'notify_trainings'} onChange={(on) => void toggle('notify_trainings', on)} />}
            />
          </div>
        </>
      )}
    </section>
  );
}

/** The switch for this browser itself, or why it cannot have one. */
export function BrowserPushRow({ isClub }: { isClub: boolean }) {
  const state = pushState.value;
  if (state === 'unsupported') {
    return <Row icon="bell" title="Уведомления" sub={<span class="row__note">Этот браузер не умеет показывать уведомления.</span>} />;
  }
  if (state === 'needs-install') {
    return <Row icon="bell" title="Уведомления" sub={<span class="row__note">На iPhone и iPad уведомления приходят, когда кабинет установлен на экран «Домой».</span>} />;
  }
  if (state === 'denied') {
    // Installed on an iPhone or an iPad, the permission is the system's, not a browser's: where to find it there.
    const where = isIOS() && standalone() ? 'в Настройках: «Уведомления» → «Tennis ID»' : 'для этого сайта в настройках браузера';
    return <Row icon="bell" title="Уведомления выключены" sub={<span class="row__note">Разрешите уведомления {where}.</span>} />;
  }
  // Installed on the home screen it is an app on the phone, not a browser: the switch says so.
  const title = standalone() ? 'Уведомления на этом устройстве' : 'Уведомления в этом браузере';
  return (
    <Row
      icon="bell"
      title={title}
      sub={state === 'on' ? (isClub ? 'Сообщения игроков, оплаты и отмены' : 'Сообщения клуба, оплата и отмены') : 'Выключены'}
      end={
        <Toggle
          label={title}
          checked={state === 'on'}
          disabled={state === 'busy'}
          onChange={async (on) => {
            if (!on) return void disablePush();
            const problem = await enablePush(isClub);
            if (problem) void infoBox('Уведомления', problem);
          }}
        />
      }
    />
  );
}
