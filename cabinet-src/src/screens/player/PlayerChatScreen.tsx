import { useTitle, useWide } from '../../lib/hooks';
import { href, route } from '../../lib/router';
import { daysBetween, monthShort, parts, time } from '../../lib/moscow';
import { playerChat, playerUnread } from '../../state/chat';
import { ChatView } from '../../ui/chat/ChatView';
import { Icon } from '../../ui/icons';
import { Page } from '../../ui/shell';

/** The club's round picture: the ball on clay, as in the app. */
export function ClubAvatar({ size = 36 }: { size?: number }) {
  return (
    <span class="club-avatar" style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" fill="currentColor" />
        <path d="M5 4.9a10 10 0 0 1 0 14.2M19 4.9a10 10 0 0 0 0 14.2" fill="none" stroke="var(--clay)" stroke-width="1.8" transform="rotate(30 12 12)" />
      </svg>
    </span>
  );
}

/** The conversation with the club's support, over the whole screen. */
export function PlayerChatScreen({ back }: { back?: string }) {
  useTitle('Поддержка');
  const thread = playerChat.value;
  if (!thread) return null;
  return <ChatView thread={thread} counterpart="Поддержка" back={back} avatar={<ClubAvatar />} empty="Напишите в клуб" />;
}

/**
 * «Чаты» for a player, as the app's `ChatListView`: one dialog with the club on a plate over the photo. On a wide
 * screen there is room for the conversation itself, so it opens at once.
 */
export function PlayerChatsTab() {
  const wide = useWide();
  if (wide || route.value.parts[1] === 'support') return <PlayerChatScreen back={wide ? undefined : 'chat'} />;
  return <ChatList />;
}

function ChatList() {
  const thread = playerChat.value;
  const messages = thread?.messages.value ?? [];
  const last = messages[messages.length - 1];
  const unread = playerUnread.value;
  const read = last && last.mine && last.at <= (thread?.counterpartReadAt.value ?? 0);
  const preview = !last
    ? 'Напишите в клуб'
    : last.text || (last.photos.length || last.localPhotos?.length ? 'Фото' : (last.files[0]?.name ?? last.topic?.detail ?? ''));
  return (
    <Page title="Чаты" wall="chats">
      <a class="chat-row" href={href('chat/support')}>
        <ClubAvatar size={58} />
        <span class="chat-row__main">
          <span class="chat-row__top">
            <b>Поддержка</b>
            {last && (
              <span class="chat-row__time">
                {last.mine && <Icon name={last.delivery === 'sending' ? 'clock' : read ? 'checks' : 'check'} />}
                {listTime(last.at)}
              </span>
            )}
          </span>
          <span class="chat-row__bottom">
            <span class="chat-row__preview">
              {last?.mine && <span class="chat-row__you">Вы: </span>}
              {preview}
            </span>
            {unread > 0 && <span class="chat-row__badge tabular">{unread}</span>}
          </span>
        </span>
      </a>
    </Page>
  );
}

/** «14:05» today, «Вчера», then «3 дек.», as the app's list. */
function listTime(at: number): string {
  const days = daysBetween(at, Date.now());
  if (days === 0) return time(at);
  if (days === 1) return 'Вчера';
  return `${parts(at).day} ${monthShort(at)}`;
}
