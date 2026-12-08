import { useEffect, useState } from 'preact/hooks';
import { useWide } from '../../lib/hooks';
import { fullName, type Thread } from '../../lib/models';
import { ms } from '../../lib/moscow';
import { href } from '../../lib/router';
import { conversation, loadThreads, markThreadRead, threads, threadsQuery, valueOf } from '../../state/admin';
import { ChatView } from '../../ui/chat/ChatView';
import { Icon } from '../../ui/icons';
import { Avatar, Skeleton, SkeletonLine } from '../../ui/kit';
import { Page } from '../../ui/shell';
import { Empty, LoadFailed, SearchField, TabTitle, useDebounced, when } from './parts';

/**
 * The club's chats, as the app's `AdminChatsView`: Telegram's rows on one card under the tab's title, searched by
 * name, address or number. On a wide screen the conversation stands beside the list.
 */
export function AdminChats({ open }: { open: string | null }) {
  const wide = useWide();
  if (!wide) return open ? <Conversation key={open} player={open} back="chats" /> : <ThreadList open={null} />;
  return (
    <div class="chats-split">
      <div class="chats-split__list">
        <ThreadList open={open} />
      </div>
      <div class="chats-split__chat">
        {open ? (
          <Conversation key={open} player={open} />
        ) : (
          <div class="chats-split__empty">
            <Icon name="chat" />
            <p>Выберите чат</p>
          </div>
        )}
      </div>
    </div>
  );
}

function ThreadList({ open }: { open: string | null }) {
  const [search, setSearch] = useState(threadsQuery.value);
  const query = useDebounced(search.trim());
  useEffect(() => {
    void loadThreads(query);
  }, [query]);
  const load = threads.value;

  let body;
  if (load.state === 'loading') {
    body = (
      <div class="threads" aria-busy="true">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} class="thread" aria-hidden="true">
            <Skeleton width={58} height={58} radius={29} />
            {/* The lines of a conversation: the name, then two lines of its last message. */}
            <span class="chat-row__main">
              <SkeletonLine line={23} width={[150, 120, 170, 135, 110, 160][i]} height={16} />
              <span style={{ display: 'grid' }}>
                <SkeletonLine line={20} width="90%" height={13} />
                <SkeletonLine line={20} width="60%" height={13} />
              </span>
            </span>
          </div>
        ))}
      </div>
    );
  } else if (load.state === 'failed') {
    body = <LoadFailed text={load.error} onRetry={() => loadThreads(query)} />;
  } else {
    // A chat opened and left without a word is no conversation: it shows once a message is in it.
    const list = load.value.filter((t) => t.last);
    if (!list.length && threadsQuery.value !== query) body = null;
    else if (!list.length)
      body = <Empty icon="chat" title={query ? 'Ничего не найдено' : 'Нет сообщений'} text={query ? undefined : 'Сообщения игроков появятся здесь.'} />;
    else
      body = (
        <div class="threads fade-in" key={threadsQuery.value}>
          {list.map((t) => (
            <ThreadRow key={t.player.id} thread={t} current={t.player.id === open} />
          ))}
        </div>
      );
  }

  return (
    <Page wall="club" documentTitle="Чаты">
      <TabTitle title="Чаты" />
      <SearchField value={search} onInput={setSearch} placeholder="Имя, почта или телефон" />
      {body}
    </Page>
  );
}

function ThreadRow({ thread, current }: { thread: Thread; current: boolean }) {
  const last = thread.last;
  const name = fullName(thread.player);
  let preview = '';
  if (last) preview = last.text || (last.photos.length ? (last.photos.length > 1 ? 'Альбом' : 'Фото') : (last.files[0]?.name ?? ''));
  return (
    <a class={`thread${current ? ' is-current' : ''}`} href={href(`chats/${thread.player.id}`)} aria-current={current ? 'page' : undefined}>
      <Avatar name={name} path={thread.player.avatar_path} size={58} />
      <span class="chat-row__main">
        <span class="chat-row__top">
          <b>{name}</b>
          {thread.last_at && <span class="chat-row__time">{when(ms(thread.last_at))}</span>}
        </span>
        <span class="chat-row__bottom">
          <span class="chat-row__preview">
            {last && !last.from_player && <span class="chat-row__you">Вы: </span>}
            {preview}
          </span>
          <span class="thread__badge">{thread.unread > 0 && <span class="chat-row__badge tabular">{thread.unread}</span>}</span>
        </span>
      </span>
    </a>
  );
}

/** The same chat as the player's, from the club's end: the club writes on the right. */
function Conversation({ player, back }: { player: string; back?: string }) {
  const thread = conversation(player);
  const known = valueOf(threads.value)?.find((t) => t.player.id === player)?.player;
  const name = known ? fullName(known) : 'Игрок';
  useEffect(() => {
    document.title = `${name} — Tennis ID`;
  }, [name]);
  useEffect(() => {
    markThreadRead(player);
    thread.start();
    return () => {
      thread.stop();
      void loadThreads();
    };
  }, [player, thread]);
  // New messages while the chat is open are read at once; the list's badge follows.
  const count = thread.messages.value.length;
  useEffect(() => {
    if (count) markThreadRead(player);
  }, [count, player]);
  return (
    <ChatView
      thread={thread}
      counterpart={name}
      back={back}
      avatar={
        <a href={href(`players/${player}`)}>
          <span class="sr-only">Карточка игрока: {name}</span>
          <Avatar name={name} path={known?.avatar_path} size={36} />
        </a>
      }
      empty="Напишите игроку"
    />
  );
}
