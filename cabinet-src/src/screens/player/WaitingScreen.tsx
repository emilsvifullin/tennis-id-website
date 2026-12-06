import { useEffect } from 'preact/hooks';
import { signOut, userId } from '../../lib/auth';
import { useTitle } from '../../lib/hooks';
import { refreshPush } from '../../lib/push';
import { href, route } from '../../lib/router';
import { load } from '../../state/cabinet';
import { closePlayerChat, openPlayerChat } from '../../state/chat';
import { confirmBox } from '../../ui/overlays';
import { wallUrl } from '../../ui/shell';
import { PlayerChatScreen } from './PlayerChatScreen';

/**
 * Signed up and not in a group yet, as the app's `MatchPointView`: the club adds the player to a group, and the
 * page checks every 45 seconds whether it has; meanwhile the player can write to the club.
 */
export function WaitingScreen() {
  useEffect(() => {
    if (userId.value) openPlayerChat(userId.value);
    // This browser's subscription goes to the account now signed in, renewed if it was made for an older key.
    void refreshPush(false);
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void load(true), 45000);
    return () => {
      window.clearInterval(timer);
      closePlayerChat();
    };
  }, []);

  if (route.value.parts[0] === 'chat') {
    return (
      <div class="standalone-chat">
        <PlayerChatScreen back="" />
      </div>
    );
  }
  return <Waiting />;
}

function Waiting() {
  useTitle('Клуб добавит вас в группу');
  return (
    <div class="waiting">
      <div class="waiting__photo" style={{ backgroundImage: `url(${wallUrl('welcome')})` }} aria-hidden="true" />
      <div class="waiting__panel">
        <p class="auth__brand" aria-label="Tennis ID">
          TENNIS&nbsp;ID<i>.</i>
        </p>
        <div class="waiting__content appear">
          <h1>Клуб добавит вас в&nbsp;группу</h1>
          <p class="lead">Как только администратор добавит вас в&nbsp;группу, здесь появятся расписание и&nbsp;оплата абонемента.</p>
          <a class="btn btn--clay btn--block" href={href('chat')}>
            Написать в клуб
          </a>
          <button
            type="button"
            class="btn btn--plain btn--block"
            onClick={async () => {
              if (await confirmBox('Выйти из аккаунта?', undefined, 'Выйти')) void signOut();
            }}
          >
            Выйти из аккаунта
          </button>
        </div>
      </div>
    </div>
  );
}
