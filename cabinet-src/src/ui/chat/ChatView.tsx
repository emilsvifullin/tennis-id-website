import { useSignalEffect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { download, signedUrl } from '../../lib/backend';
import { fileSize, uuid } from '../../lib/format';
import type { ReplyRef } from '../../lib/models';
import { chatDay, time } from '../../lib/moscow';
import { storage } from '../../lib/storage';
import type { ChatMessage, ChatThread, LocalFile, LocalPhoto } from '../../state/chat';
import { Icon } from '../icons';
import { copyText } from '../kit';
import { alertBox, infoBox, openMenu, toast, type MenuItem } from '../overlays';
import { href } from '../../lib/router';
import { wallUrl } from '../shell';
import { PhotoViewer } from './PhotoViewer';

/**
 * A conversation, as the app's chat: the club and a player write to each other with text, photos and files, reply
 * to a message, change or delete their own, and see when the other side has read them. The same view serves the
 * player's «Поддержка» and each player's chat in the club's panel.
 */

const MAX_PHOTOS = 10;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const NEAR_BOTTOM = 120;

interface Props {
  thread: ChatThread;
  /** The other side's name: «Поддержка» for a player, the player's name for the club. */
  counterpart: string;
  /** Where the round back button leads; none where the conversation is the page itself. */
  back?: string;
  /** The other side's picture, in the round glass at the right of the bar. */
  avatar: ComponentChildren;
  empty: string;
}

export function ChatView({ thread, counterpart, back, avatar, empty }: Props) {
  const messages = thread.messages.value;
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [newBelow, setNewBelow] = useState(0);
  const [selecting, setSelecting] = useState<Set<string> | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [viewer, setViewer] = useState<{ photos: { id: string; path?: string; url?: string; aspect: number }[]; index: number } | null>(null);
  const readAt = thread.counterpartReadAt.value;
  // What was already there when the conversation opened comes in quietly; only what arrives after flies in.
  const seen = useRef<{ ids: Set<string>; at: number } | null>(null);
  if (seen.current === null && thread.phase.value !== 'loading') seen.current = { ids: new Set(messages.map((m) => m.id)), at: Date.now() - 2000 };

  // The newest at the bottom, where the conversation opens; a new message keeps it there unless one reads above.
  const scrollToBottom = useCallback((smooth = false) => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setNewBelow(0);
  }, []);

  const lastMessage = messages[messages.length - 1];
  const lastId = lastMessage?.id;
  const lastMine = lastMessage?.mine;
  const firstId = messages[0]?.id;
  const prevFirst = useRef<{ id?: string; height: number }>({ height: 0 });
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // Older messages came in above: what was on the screen stays where it was.
    if (prevFirst.current.id && firstId !== prevFirst.current.id && prevFirst.current.height) {
      list.scrollTop += list.scrollHeight - prevFirst.current.height;
    } else if (atBottom.current) {
      scrollToBottom();
    } else {
      if (lastMine === false) setNewBelow((n) => n + 1);
      else if (lastMine) scrollToBottom(true);
    }
    prevFirst.current = { id: firstId, height: list.scrollHeight };
  }, [lastId, lastMine, firstId, messages.length, scrollToBottom]);

  // The keyboard opened or the composer grew: the end of the conversation stays in view, as in a messenger.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (atBottom.current) list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  // Read while the conversation is on the screen and its end is in view.
  useSignalEffect(() => {
    if (thread.unread.value > 0 && atBottom.current && document.visibilityState === 'visible') thread.markRead();
  });
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && atBottom.current && thread.markRead();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [thread]);

  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM;
    atBottom.current = near;
    if (near) {
      setNewBelow(0);
      thread.markRead();
    }
    prevFirst.current = { id: firstId, height: list.scrollHeight };
  };

  const days = useMemo(() => {
    const groups: { day: string; items: ChatMessage[] }[] = [];
    for (const m of messages) {
      const day = chatDay(m.at);
      const last = groups[groups.length - 1];
      if (last?.day === day) last.items.push(m);
      else groups.push({ day, items: [m] });
    }
    return groups;
  }, [messages]);

  const actions = (message: ChatMessage, anchor: HTMLElement | { x: number; y: number }) => {
    if (message.delivery) {
      openMenu(anchor, [
        ...(message.delivery === 'failed' ? [{ label: 'Повторить', icon: 'refresh' as const, run: () => thread.retry(message.id) }] : []),
        { label: 'Отменить отправку', icon: 'trash', danger: true, run: () => thread.discard(message.id) },
      ]);
      return;
    }
    const items: MenuItem[] = [
      { label: 'Ответить', icon: 'reply', run: () => setReplyTo({ id: message.id, from_player: message.from_player, text: preview(message) }) },
    ];
    if (message.text) items.push({ label: 'Скопировать', icon: 'copy', run: () => void copyText(message.text).then((ok) => ok && toast('Скопировано')) });
    if (message.mine && message.text) items.push({ label: 'Изменить', icon: 'pencil', run: () => setEditing(message) });
    items.push({ label: 'Выбрать', icon: 'check', run: () => setSelecting(new Set([message.id])) });
    items.push({ label: 'Удалить', icon: 'trash', danger: true, separated: true, run: () => void remove([message]) });
    openMenu(anchor, items);
  };

  const remove = async (list: ChatMessage[]) => {
    if (!list.length) return;
    const allMine = list.every((m) => m.mine);
    const title = list.length === 1 ? 'Удалить сообщение?' : `Удалить сообщения (${list.length})?`;
    const choice = await alertBox(title, undefined, [
      ...(allMine ? [{ label: 'Удалить у всех', role: 'destructive' as const }] : []),
      { label: 'Удалить у меня', role: 'destructive' },
      { label: 'Отмена', role: 'cancel' },
    ]);
    if (choice === null) return;
    const label = allMine ? ['all', 'me', 'cancel'][choice] : ['me', 'cancel'][choice];
    if (label === 'cancel') return;
    setSelecting(null);
    const gone = await vanish(list.map((m) => m.id));
    const problem = await thread.remove(
      list.map((m) => m.id),
      label === 'all',
    );
    if (problem) {
      gone.forEach((a) => a.cancel());
      void infoBox('Не удалось удалить', problem);
    }
  };

  const selected = selecting ? messages.filter((m) => selecting.has(m.id)) : [];
  // The ordinary title comes back with its own small motion only after selecting, not when the chat opens.
  const wasSelecting = useRef(false);
  useEffect(() => {
    if (selecting) wasSelecting.current = true;
  }, [selecting]);

  return (
    <div class="chat">
      <div class="chat__wall" style={{ backgroundImage: `url(${wallUrl('chats')})` }} aria-hidden="true" />
      {selecting ? (
        <div key="select" class="chat__head chat__head--select">
          <button type="button" class="btn btn--plain" onClick={() => setSelecting(null)}>
            Отмена
          </button>
          <span class="chat__select-count" aria-live="polite">
            <span key={selecting.size}>{selecting.size ? `Выбрано: ${selecting.size}` : 'Выберите сообщения'}</span>
          </span>
          <span />
        </div>
      ) : (
        <div key="head" class={`chat__head${wasSelecting.current ? ' is-back' : ''}`}>
          {back !== undefined ? (
            <a class="icon-btn chat__back" href={href(back)} aria-label="Назад">
              <Icon name="chevronLeft" />
            </a>
          ) : (
            <span />
          )}
          <h1 class="chat__title">{counterpart}</h1>
          <span class="chat__avatar">{avatar}</span>
        </div>
      )}
      <div class="chat__list" ref={listRef} onScroll={onScroll} role="log" aria-label={`Переписка: ${counterpart}`} aria-live="polite">
        {thread.phase.value === 'loading' && !messages.length ? (
          <ChatSkeleton />
        ) : thread.phase.value === 'failed' && !messages.length ? (
          <div class="state" role="alert">
            <Icon name="offline" />
            <h2>Не удалось загрузить</h2>
            <p>{thread.error.value}</p>
            <button type="button" class="btn btn--glass btn--md" onClick={() => void thread.reload()}>
              Повторить
            </button>
          </div>
        ) : !messages.length ? (
          <div class="chat__empty">
            <Icon name="chat" />
            <p>{empty}</p>
          </div>
        ) : (
          <>
            {thread.hasEarlier.value && (
              <button type="button" class="btn btn--glass btn--sm chat__earlier" onClick={() => void thread.loadEarlier()}>
                Показать ранние
              </button>
            )}
            {days.map((group) => (
              <section key={group.day} class="chat__day" aria-label={group.day}>
                <h3 class="chat__date">
                  <span>{group.day}</span>
                </h3>
                {group.items.map((m, i) => (
                  <Bubble
                    key={m.id}
                    message={m}
                    counterpart={counterpart}
                    read={m.mine && m.at <= readAt}
                    tail={group.items[i + 1]?.mine !== m.mine}
                    joinsPrev={group.items[i - 1]?.mine === m.mine}
                    fresh={!!seen.current && !seen.current.ids.has(m.id) && m.at > seen.current.at}
                    selecting={selecting}
                    onToggle={() => {
                      const next = new Set(selecting);
                      if (next.has(m.id)) next.delete(m.id);
                      else next.add(m.id);
                      setSelecting(next);
                    }}
                    onActions={(anchor) => actions(m, anchor)}
                    onReply={() => !m.delivery && setReplyTo({ id: m.id, from_player: m.from_player, text: preview(m) })}
                    onPhoto={(index) => {
                      const photos = m.localPhotos?.length
                        ? m.localPhotos.map((p) => ({ id: p.id, url: p.url, aspect: p.aspect }))
                        : m.photos.map((p) => ({ id: p.id, path: p.path, aspect: p.aspect_ratio }));
                      setViewer({ photos, index });
                    }}
                  />
                ))}
              </section>
            ))}
          </>
        )}
      </div>
      {newBelow > 0 && (
        <button type="button" class="chat__down" aria-label="К последнему сообщению" onClick={() => scrollToBottom(true)}>
          <Icon name="chevronDown" />
          <span class="badge badge--clay">{newBelow}</span>
        </button>
      )}
      <div class={`chat__foot${selecting ? ' is-selecting' : ''}`}>
        <div class="chat__compose" inert={selecting ? true : undefined}>
          <Composer
              key={editing?.id ?? 'new'}
              thread={thread}
              counterpart={counterpart}
              replyTo={replyTo}
              editing={editing}
              onCancelReply={() => setReplyTo(null)}
              onCancelEdit={() => setEditing(null)}
              onSent={() => {
                setReplyTo(null);
                setEditing(null);
                atBottom.current = true;
                requestAnimationFrame(() => scrollToBottom(true));
              }}
            />
        </div>
        <div class="chat__selectbar" inert={selecting ? undefined : true} aria-hidden={!selecting}>
          <button type="button" class="chat__selectbar-btn is-danger" disabled={!selecting?.size} onClick={() => void remove(selected)}>
            <Icon name="trash" />
            <span>Удалить{selecting?.size ? ` (${selecting.size})` : ''}</span>
          </button>
        </div>
      </div>
      {viewer && <PhotoViewer photos={viewer.photos} start={viewer.index} onClose={() => setViewer(null)} />}
    </div>
  );
}

function preview(m: ChatMessage): string {
  if (m.text) return m.text;
  if (m.photos.length || m.localPhotos?.length) return 'Фото';
  if (m.files.length || m.localFiles?.length) return 'Файл';
  return 'Сообщение';
}

function ChatSkeleton() {
  return (
    <div class="chat__skeleton" aria-busy="true" aria-label="Загрузка">
      {[60, 40, 72, 30, 52].map((w, i) => (
        <div key={i} class={`sk chat__sk${i % 2 ? ' is-mine' : ''}`} style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

// MARK: A message

function Bubble({
  message: m,
  counterpart,
  read,
  tail,
  joinsPrev,
  fresh,
  selecting,
  onToggle,
  onActions,
  onReply,
  onPhoto,
}: {
  message: ChatMessage;
  counterpart: string;
  read: boolean;
  tail: boolean;
  joinsPrev: boolean;
  fresh?: boolean;
  selecting: Set<string> | null;
  onToggle: () => void;
  onActions: (anchor: HTMLElement | { x: number; y: number }) => void;
  onReply: () => void;
  onPhoto: (index: number) => void;
}) {
  const press = useRef<number>(0);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; active: boolean; dx: number; armed: boolean } | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const isSelected = !!selecting?.has(m.id);
  const photos = m.localPhotos?.length ? m.localPhotos.map((p) => ({ id: p.id, url: p.url, aspect: p.aspect })) : m.photos.map((p) => ({ id: p.id, path: p.path, aspect: p.aspect_ratio }));
  const files = m.localFiles?.length ? m.localFiles.map((f) => ({ id: f.id, name: f.name, size: f.size })) : m.files;
  // The quoted message is this side's own when it came from the same side as one this side wrote.
  const replyMine = m.reply_to ? (m.reply_to.from_player === m.from_player) === m.mine : false;

  const endPress = () => {
    window.clearTimeout(press.current);
    press.current = 0;
  };
  const startPress = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || selecting) return;
    // A second finger: a pinch to zoom the page, neither a press nor a swipe to answer.
    if (drag.current) {
      releasePress(false);
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, active: false, dx: 0, armed: false };
    const point = { x: e.clientX, y: e.clientY };
    press.current = window.setTimeout(() => {
      press.current = 0;
      drag.current = null;
      navigator.vibrate?.(8);
      onActions(point);
    }, 480);
  };
  const SWIPE = 64;
  const movePress = (e: PointerEvent) => {
    const d = drag.current;
    const node = root.current;
    if (!d || d.id !== e.pointerId || !node) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) endPress();
      if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        d.active = true;
        node.style.transition = 'none';
      } else if (Math.abs(dy) > 10) drag.current = null;
      return;
    }
    // Past the point of answering the pull gets heavier, as a rubber band.
    const pull = Math.min(0, dx);
    d.dx = pull < -SWIPE ? -SWIPE + (pull + SWIPE) * 0.3 : pull;
    node.style.transform = `translateX(${d.dx}px)`;
    node.style.setProperty('--pull', String(Math.min(1, -d.dx / SWIPE)));
    const armed = d.dx <= -SWIPE;
    if (armed !== d.armed) {
      d.armed = armed;
      node.classList.toggle('is-armed', armed);
      if (armed) navigator.vibrate?.(6);
    }
  };
  const releasePress = (answer = true) => {
    endPress();
    const d = drag.current;
    drag.current = null;
    const node = root.current;
    if (!d?.active || !node) return;
    node.style.transition = '';
    node.style.transform = '';
    node.style.setProperty('--pull', '0');
    node.classList.remove('is-armed');
    if (answer && d.armed) onReply();
  };

  return (
    <div
      ref={root}
      data-msg={m.id}
      class={`msg${m.mine ? ' msg--mine' : ''}${tail ? ' msg--tail' : ''}${joinsPrev ? ' msg--joined' : ''}${isSelected ? ' is-selected' : ''}${selecting ? ' is-selecting' : ''}${fresh ? ' is-new' : ''}`}
      onClick={selecting ? onToggle : undefined}
      onContextMenu={(e) => {
        if (selecting) return;
        e.preventDefault();
        onActions({ x: e.clientX, y: e.clientY });
      }}
      onPointerDown={startPress}
      onPointerUp={() => releasePress()}
      onPointerMove={movePress}
      onPointerCancel={() => releasePress()}
    >
      {!selecting && (
        <span class="msg__swipe" aria-hidden="true">
          <Icon name="reply" />
        </span>
      )}
      {selecting && (
        <span class={`check msg__check${isSelected ? ' is-on' : ''}`} role="checkbox" aria-checked={isSelected} aria-label="Выбрать сообщение">
          <Icon name="check" />
        </span>
      )}
      <div class={`bubble${photos.length && !m.text && !m.reply_to && !m.topic ? ' bubble--media' : ''}${m.delivery === 'failed' ? ' is-failed' : ''}`}>
        {m.reply_to && (
          <div class="quote-ref">
            <b>{replyMine ? 'Вы' : counterpart}</b>
            <span>{m.reply_to.text}</span>
          </div>
        )}
        {m.topic && (
          <div class="quote-ref quote-ref--topic">
            <b>{m.topic.kind === 'training' ? 'Тренировка' : 'Оплата абонемента'}</b>
            <span>{m.topic.detail}</span>
          </div>
        )}
        {photos.length > 0 && <PhotoGrid photos={photos} sending={m.delivery === 'sending'} onOpen={onPhoto} />}
        {files.map((f) => (
          <FileRow key={f.id} file={f} mine={m.mine} local={m.localFiles?.find((l) => l.id === f.id)} />
        ))}
        {m.text && <p class="bubble__text">{withLinks(m.text)}</p>}
        {tail && (
          <svg class="bubble__tail" viewBox="-18 -16 23 16" aria-hidden="true">
            <path d="M0 -16V-9.6C0 -3 2.5 -0.5 5 0C0.5 0.5 -5 -0.5 -9 -3C-12 -0.8 -14 0 -18 0V-16Z" />
          </svg>
        )}
        <span class="bubble__meta">
          {m.edited_at && <span>изменено</span>}
          <span class="tabular">{time(m.at)}</span>
          {m.mine && (
            <span class="bubble__ticks" role="img" aria-label={m.delivery === 'sending' ? 'Отправляется' : m.delivery === 'failed' ? 'Не отправлено' : read ? 'Прочитано' : 'Доставлено'}>
              <Icon name={m.delivery === 'sending' ? 'clock' : m.delivery === 'failed' ? 'alert' : read ? 'checks' : 'check'} />
            </span>
          )}
        </span>
      </div>
      {!selecting && (
        <button ref={moreRef} type="button" class="msg__more" aria-label="Действия с сообщением" onClick={() => moreRef.current && onActions(moreRef.current)}>
          <Icon name="more" />
        </button>
      )}
      {m.delivery === 'failed' && (
        <p class="msg__failed" role="alert">
          Не отправлено ·{' '}
          <button type="button" class="link" onClick={() => onActions(moreRef.current ?? { x: 0, y: 0 })}>
            Повторить
          </button>
        </p>
      )}
    </div>
  );
}

function PhotoGrid({ photos, sending, onOpen }: { photos: { id: string; path?: string; url?: string; aspect: number }[]; sending: boolean; onOpen: (index: number) => void }) {
  const single = photos.length === 1;
  // A photo that did not come is tried again from its tile; the viewer opens only for one that is there.
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const [tries, setTries] = useState<Record<string, number>>({});
  return (
    <div class={`photos photos--${Math.min(photos.length, 4)}`}>
      {photos.slice(0, 4).map((p, i) => {
        const lost = failed.has(p.id);
        return (
          <button
            key={p.id}
            type="button"
            class="photos__item"
            style={single ? { aspectRatio: String(Math.min(2, Math.max(0.6, p.aspect || 1))) } : undefined}
            aria-label={lost ? `Фото ${i + 1} из ${photos.length} не загрузилось, повторить` : `Фото ${i + 1} из ${photos.length}`}
            onClick={(e) => {
              e.stopPropagation();
              if (!lost) return onOpen(i);
              setFailed((set) => new Set([...set].filter((id) => id !== p.id)));
              setTries((t) => ({ ...t, [p.id]: (t[p.id] ?? 0) + 1 }));
            }}
          >
            <RemoteImage
              key={`${p.id}:${tries[p.id] ?? 0}`}
              path={p.path}
              url={p.url}
              sending={sending}
              onFailed={() => setFailed((set) => new Set(set).add(p.id))}
            />
            {i === 3 && photos.length > 4 && <span class="photos__more">+{photos.length - 4}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** An address in a message opens in a new tab, shown as a person reads it (Cyrillic, not percent codes). */
const ADDRESS = /\bhttps?:\/\/[^\s<>«»"]+[^\s<>«»".,;:!?)\]]/gi;

function withLinks(text: string): ComponentChildren {
  const parts: ComponentChildren[] = [];
  let at = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const start = match.index ?? 0;
    if (start > at) parts.push(text.slice(at, start));
    const address = match[0];
    let shown = address;
    try {
      shown = decodeURI(address);
    } catch {
      /* not well-formed: shown as written */
    }
    parts.push(
      <a key={start} class="bubble__link" href={address} target="_blank" rel="noopener noreferrer">
        {shown}
      </a>,
    );
    at = start + address.length;
  }
  if (!parts.length) return text;
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/**
 * A photo from the club's storage (or a local one being sent). Until it is there: the box at the photo's own size
 * with a soft shimmer and a small spinner, so nothing moves when it comes; then the photo fades in. A photo being
 * sent shows blurred under a spinner until it is delivered. One that does not come shows a quiet «Повторить»: in a
 * tile the tile retries (`onFailed`), elsewhere (`retry`) its own button does.
 */
export function RemoteImage({
  path,
  url,
  alt = '',
  sending = false,
  retry = false,
  onFailed,
}: {
  path?: string;
  url?: string;
  alt?: string;
  sending?: boolean;
  retry?: boolean;
  onFailed?: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [src, setSrc] = useState<string | null>(url ?? null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const told = useRef(onFailed);
  told.current = onFailed;
  const fail = () => {
    setFailed(true);
    told.current?.();
  };
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    if (url) {
      setSrc(url);
      return;
    }
    setSrc(null);
    if (!path) return;
    let live = true;
    signedUrl(path)
      .then((u) => live && setSrc(u))
      .catch(() => {
        if (!live) return;
        setFailed(true);
        told.current?.();
      });
    return () => {
      live = false;
    };
  }, [path, url, attempt]);
  if (failed) {
    const body = (
      <>
        <Icon name="photo" />
        <span>Повторить</span>
      </>
    );
    return retry ? (
      <button type="button" class="photo photo--failed" aria-label="Фото не загрузилось, повторить" onClick={() => setAttempt((n) => n + 1)}>
        {body}
      </button>
    ) : (
      <span class="photo photo--failed">{body}</span>
    );
  }
  const waiting = !loaded || sending;
  return (
    <span class={`photo${loaded ? ' is-loaded' : ''}${sending ? ' is-sending' : ''}`} aria-busy={waiting || undefined}>
      {src && (
        <img
          key={src}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          ref={(img) => {
            // Already there (from the cache, or a local file): its load event may have passed before this render.
            if (img?.complete && img.naturalWidth > 0) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          onError={fail}
        />
      )}
      {waiting && (
        <span class="photo__wait" aria-hidden="true">
          <span class="spinner" />
        </span>
      )}
    </span>
  );
}

function FileRow({ file, mine, local }: { file: { id: string; name: string; size: number; path?: string }; mine: boolean; local?: LocalFile }) {
  const [busy, setBusy] = useState(false);
  const open = async (e: Event) => {
    e.stopPropagation();
    if (local) {
      const url = URL.createObjectURL(local.file);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return;
    }
    if (!file.path) return;
    setBusy(true);
    try {
      const blob = await download(file.path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      void infoBox('Файл больше недоступен.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" class={`file${mine ? ' file--mine' : ''}`} onClick={open} aria-label={`Файл ${file.name}, ${fileSize(file.size)}`}>
      <span class="file__icon">{busy ? <span class="spinner" /> : <Icon name="file" />}</span>
      <span class="file__text">
        <b>{file.name}</b>
        <small>{fileSize(file.size)}</small>
      </span>
    </button>
  );
}

// MARK: The composer

/** Turns a picked photo into a JPEG no larger than the app sends, upright, with its proportions. */
async function preparePhoto(file: File): Promise<LocalPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('jpeg'))), 'image/jpeg', 0.85));
  return { id: uuid(), url: URL.createObjectURL(blob), aspect: width / height, blob };
}

function Composer({
  thread,
  counterpart,
  replyTo,
  editing,
  onCancelReply,
  onCancelEdit,
  onSent,
}: {
  thread: ChatThread;
  counterpart: string;
  replyTo: ReplyRef | null;
  editing: ChatMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSent: () => void;
}) {
  const draftKey = `tennis-chat-draft:${thread.player}:${thread.isClub ? 'club' : 'player'}`;
  const [text, setText] = useState(() => (editing ? editing.text : (storage.get(draftKey) ?? '')));
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const anyInput = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLButtonElement>(null);
  const topic = thread.draftTopic.value;

  // The draft is kept a moment after typing stops, not on every key; leaving the chat keeps it at once.
  const latest = useRef({ text, editing });
  latest.current = { text, editing };
  useEffect(() => {
    if (editing) return;
    const timer = window.setTimeout(() => storage.set(draftKey, text), 400);
    return () => window.clearTimeout(timer);
  }, [draftKey, editing, text]);
  useLayoutEffect(
    () => () => {
      if (!latest.current.editing) storage.set(draftKey, latest.current.text);
    },
    [draftKey],
  );

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  useEffect(() => {
    if (editing || replyTo || topic) area.current?.focus();
  }, [editing, replyTo, topic]);

  // The photos waiting in the composer, as of now: two picks in a row (the second before the first is drawn) share
  // the ten places, and photos never sent let go of their previews.
  const waiting = useRef(photos);
  waiting.current = photos;
  const reserved = useRef(0);
  useEffect(() => () => waiting.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const addFiles = async (list: FileList | File[]) => {
    const picked = [...list];
    const images = picked.filter((f) => /^image\/(jpeg|png|webp|heic|heif|gif)$/.test(f.type));
    const others = picked.filter((f) => !images.includes(f));
    const room = Math.max(0, MAX_PHOTOS - waiting.current.length - reserved.current);
    if (images.length > room) toast(`Не больше ${MAX_PHOTOS} фото в одном сообщении`, 'alert');
    const prepared: LocalPhoto[] = [];
    const taking = images.slice(0, room);
    reserved.current += taking.length;
    try {
      for (const image of taking) {
        try {
          prepared.push(await preparePhoto(image));
        } catch {
          // A format the browser cannot draw (HEIC on some systems) goes as a file instead.
          others.push(image);
        }
      }
    } finally {
      reserved.current -= taking.length;
    }
    const tooBig = others.filter((f) => f.size > MAX_FILE_BYTES);
    if (tooBig.length) toast('Файлы больше 50 МБ не отправить', 'alert');
    setPhotos((p) => [...p, ...prepared]);
    setFiles((f) => [...f, ...others.filter((o) => o.size <= MAX_FILE_BYTES).map((file) => ({ id: uuid(), name: file.name, size: file.size, file }))]);
  };

  const submit = async () => {
    if (editing) {
      const value = text.trim();
      if (!value || value === editing.text) {
        onCancelEdit();
        return;
      }
      onSent();
      const problem = await thread.edit(editing.id, value);
      if (problem) void infoBox('Не удалось изменить', problem);
      return;
    }
    if (!text.trim() && !photos.length && !files.length) return;
    thread.send({ text, topic, replyTo, photos, files });
    sendSound();
    thread.draftTopic.value = null;
    setText('');
    setPhotos([]);
    setFiles([]);
    storage.remove(draftKey);
    onSent();
  };

  const canSend = editing ? !!text.trim() : !!(text.trim() || photos.length || files.length);

  return (
    <form
      class={`composer${dragging ? ' is-dragging' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onDragOver={(e) => {
        if (editing || !e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      // Moving over the composer's own parts is no leaving: the highlight would blink on every child.
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false);
      }}
      onDrop={(e) => {
        if (editing) return;
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer?.files.length) void addFiles(e.dataTransfer.files);
      }}
    >
      {(editing || replyTo || topic) && (
        <div class="composer__context">
          <Icon name={editing ? 'pencil' : replyTo ? 'reply' : topic?.kind === 'payment' ? 'card' : 'calendar'} />
          <span class="composer__context-text">
            <b>{editing ? 'Редактирование' : replyTo ? `В ответ ${replyTo.from_player === !thread.isClub ? 'себе' : counterpart}` : topic?.kind === 'payment' ? 'Оплата абонемента' : 'Тренировка'}</b>
            <span>{editing ? editing.text : replyTo ? replyTo.text : topic?.detail}</span>
          </span>
          <button
            type="button"
            class="icon-btn icon-btn--sm icon-btn--bare"
            aria-label={editing ? 'Отменить редактирование' : replyTo ? 'Отменить ответ' : 'Убрать тему'}
            onClick={() => {
              if (editing) {
                onCancelEdit();
                setText(storage.get(draftKey) ?? '');
              } else if (replyTo) onCancelReply();
              else thread.draftTopic.value = null;
            }}
          >
            <Icon name="close" />
          </button>
        </div>
      )}
      {(photos.length > 0 || files.length > 0) && (
        <div class="composer__attachments">
          {photos.map((p) => (
            <div key={p.id} class="attachment attachment--photo">
              <img src={p.url} alt="" />
              <button
                type="button"
                aria-label="Удалить фото"
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  setPhotos((list) => list.filter((x) => x.id !== p.id));
                }}
              >
                <Icon name="close" />
              </button>
            </div>
          ))}
          {files.map((f) => (
            <div key={f.id} class="attachment attachment--file">
              <Icon name="file" />
              <span>
                <b>{f.name}</b>
                <small>{fileSize(f.size)}</small>
              </span>
              <button type="button" aria-label="Удалить файл" onClick={() => setFiles((list) => list.filter((x) => x.id !== f.id))}>
                <Icon name="close" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div class="composer__row">
        {!editing && (
          <button
            ref={attachRef}
            type="button"
            class="icon-btn composer__attach"
            aria-label="Добавить вложение"
            onClick={() => {
              // A phone's own chooser already offers the library, the camera and files: one tap, not two.
              if (matchMedia('(pointer: coarse)').matches) {
                anyInput.current?.click();
                return;
              }
              if (attachRef.current)
                openMenu(
                  attachRef.current,
                  [
                    { label: 'Фото', icon: 'photo', run: () => photoInput.current?.click() },
                    { label: 'Файл', icon: 'file', run: () => fileInput.current?.click() },
                  ],
                  'start',
                );
            }}
          >
            <Icon name="plus" />
          </button>
        )}
        <div class="composer__field">
          <label class="sr-only" for={`composer-${thread.player}`}>
            Сообщение
          </label>
          <textarea
            autoComplete="off"
            id={`composer-${thread.player}`}
            ref={area}
            rows={1}
            placeholder="Сообщение"
            value={text}
            enterkeyhint="send"
            onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              // Enter sends on a keyboard; on a phone it is a new line, as in the app.
              if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover) and (pointer: fine)').matches) {
                e.preventDefault();
                void submit();
              }
              if (e.key === 'Escape' && editing) onCancelEdit();
            }}
            onPaste={(e) => {
              const pasted = [...(e.clipboardData?.files ?? [])];
              if (pasted.length && !editing) {
                e.preventDefault();
                void addFiles(pasted);
              }
            }}
          />
          <button type="submit" class={`composer__send${canSend ? ' is-shown' : ''}`} aria-label={editing ? 'Сохранить' : 'Отправить'} disabled={!canSend}>
            <Icon name={editing ? 'check' : 'send'} />
          </button>
        </div>
      </div>
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const input = e.currentTarget as HTMLInputElement;
          if (input.files) void addFiles(input.files);
          input.value = '';
        }}
      />
      <input
        ref={anyInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const input = e.currentTarget as HTMLInputElement;
          if (input.files) void addFiles(input.files);
          input.value = '';
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const input = e.currentTarget as HTMLInputElement;
          if (input.files) void addFiles(input.files);
          input.value = '';
        }}
      />
    </form>
  );
}

/**
 * Deleted messages go as in Telegram: the bubble shrinks and fades in place while the gap under it closes, so the
 * list slides up into the space instead of jumping. Resolves when they are out of sight; the animations are
 * returned, to be undone if the server refuses.
 */
async function vanish(ids: string[]): Promise<Animation[]> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
  const nodes = ids.map((id) => document.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`)).filter((n): n is HTMLElement => !!n);
  const animations = nodes.map((node, i) =>
    node.animate(
      [
        { height: `${node.offsetHeight}px`, opacity: 1, transform: 'none', filter: 'none', overflow: 'hidden' },
        { opacity: 0, transform: 'scale(0.86)', filter: 'blur(4px)', offset: 0.55, overflow: 'hidden' },
        { height: '0px', paddingTop: '0px', opacity: 0, transform: 'scale(0.86)', filter: 'blur(4px)', overflow: 'hidden' },
      ],
      { duration: 340, delay: Math.min(i, 8) * 24, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
    ),
  );
  await Promise.all(animations.map((a) => a.finished.catch(() => undefined)));
  return animations;
}

/** A soft «pop» on sending, as Telegram's: two quiet sine notes, a few hundredths of a second, no file to load. */
let audio: AudioContext | null = null;
function sendSound(): void {
  try {
    audio ??= new AudioContext();
    const now = audio.currentTime;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(620, now);
    tone.frequency.exponentialRampToValueAtTime(1180, now + 0.07);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    tone.connect(gain).connect(audio.destination);
    tone.start(now);
    tone.stop(now + 0.16);
  } catch {
    // No sound where the browser has no audio: sending is what matters.
  }
}
