import { computed, signal } from '@preact/signals';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { CHAT_POLL_MS } from '../config';
import { backend, removeFiles, rpc, upload } from '../lib/backend';
import { messageOf } from '../lib/errors';
import type { Message, MessageRow, RemoteFile, RemotePhoto, ReplyRef, SupportState, Topic } from '../lib/models';
import { ms } from '../lib/moscow';
import { uuid } from '../lib/format';

/**
 * One conversation between a player and the club, as the app's `LiveSupport`: the history from the server, the
 * live feed for what changes (new messages, edits, deletions, the other side reading), and what this side sends.
 * While the live feed is down the chat asks the server every few seconds.
 */

export interface LocalPhoto {
  id: string;
  url: string;
  aspect: number;
  blob: Blob;
}

export interface LocalFile {
  id: string;
  name: string;
  size: number;
  file: File;
}

export interface ChatMessage extends Message {
  /** Written on this side: the player's own in the player's chat, the club's in the club's. */
  mine: boolean;
  /** A message on its way, or one that did not go: it stays, with «Повторить». */
  delivery?: 'sending' | 'failed';
  localPhotos?: LocalPhoto[];
  localFiles?: LocalFile[];
  at: number;
}

export interface Draft {
  text: string;
  topic: Topic | null;
  replyTo: ReplyRef | null;
  photos: LocalPhoto[];
  files: LocalFile[];
}

const HISTORY_LIMIT = 300;
const POLL_LIMIT = 100;
const HIDDEN_POLL_MS = 30000;

/**
 * Read marks sent, numbered across every conversation. A count of unread messages the server gave for a request made
 * before a read mark, or while one is still on its way, can hold messages that are already read on the screen: taken
 * as it is, the badge that just went came back and went again with the next poll.
 */
let readMarks = 0;
export const readMarksSent = () => readMarks;

export class ChatThread {
  readonly messages = signal<ChatMessage[]>([]);
  readonly phase = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly error = signal('');
  readonly counterpartReadAt = signal(0);
  readonly unread = signal(0);
  private lastRead = 0;
  private readConfirmed = true;
  /** Whether the live feed is on; off, the chat polls. */
  readonly live = signal(false);
  readonly hasEarlier = signal(false);
  /** What the composer holds: a topic set by «Написать в поддержку», a reply, a draft kept between visits. */
  readonly draftTopic = signal<Topic | null>(null);
  readonly draftText = signal('');

  private channel: RealtimeChannel | null = null;
  private timer = 0;
  private running = false;
  private outgoing = new Map<string, ChatMessage>();
  /** Told of each message once the server has it (the club's list of chats shows it at once). */
  onSent: ((message: Message) => void) | null = null;

  constructor(
    /** The player whose conversation this is. */
    readonly player: string,
    /** Opened by the club: its own messages are those not from the player. */
    readonly isClub: boolean,
  ) {}

  private get playerParam(): string | null {
    return this.isClub ? this.player : null;
  }

  private toLocal(message: Message): ChatMessage {
    return { ...message, mine: this.isClub ? !message.from_player : message.from_player, at: ms(message.created_at) };
  }

  /** Starts loading and listening; call `stop` when the conversation is not needed any more. */
  start(): void {
    if (this.running) return;
    this.running = true;
    void this.reload();
    this.subscribe();
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.unsubscribe();
    window.clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private onVisible = () => {
    if (document.visibilityState === 'visible') void this.reload();
    this.schedulePoll();
  };

  // MARK: Loading

  async reload(): Promise<void> {
    const asked = readMarks;
    try {
      const [history, state] = await Promise.all([
        rpc<Message[]>('tennis_support_history', { p_player: this.playerParam, p_limit: HISTORY_LIMIT }),
        rpc<SupportState>('tennis_support_state', { p_player: this.playerParam }),
      ]);
      this.replace(history, true);
      this.hasEarlier.value = history.length >= HISTORY_LIMIT;
      this.applyState(state, asked);
      this.phase.value = 'ready';
    } catch (error) {
      if (this.phase.value !== 'ready') {
        this.error.value = messageOf(error);
        this.phase.value = 'failed';
      }
    }
  }

  /** The newest part of the history, merged in: what is gone from that stretch is gone here too. */
  private async poll(): Promise<void> {
    const asked = readMarks;
    try {
      const [recent, state] = await Promise.all([
        rpc<Message[]>('tennis_support_history', { p_player: this.playerParam, p_limit: POLL_LIMIT }),
        rpc<SupportState>('tennis_support_state', { p_player: this.playerParam }),
      ]);
      this.replace(recent, recent.length < POLL_LIMIT);
      this.applyState(state, asked);
      if (this.phase.value !== 'ready') this.phase.value = 'ready';
    } catch {
      /* the next turn tries again */
    }
  }

  async loadEarlier(): Promise<void> {
    const first = this.messages.value.find((m) => !m.delivery);
    if (!first) return;
    try {
      const older = await rpc<Message[]>('tennis_support_history', {
        p_player: this.playerParam,
        p_before: first.created_at,
        p_limit: HISTORY_LIMIT,
      });
      const known = new Set(this.messages.value.map((m) => m.id));
      const added = older.filter((m) => !known.has(m.id)).map((m) => this.toLocal(m));
      this.messages.value = [...added, ...this.messages.value];
      this.hasEarlier.value = older.length >= HISTORY_LIMIT;
    } catch {
      /* the button stays */
    }
  }

  /**
   * Puts the server's messages in place. `whole` says the answer reaches back to the start of what is shown; if not,
   * only the stretch it covers is replaced and the older ones stay.
   */
  private replace(server: Message[], whole: boolean): void {
    const incoming = server.map((m) => this.toLocal(m));
    const since = whole || !incoming.length ? -Infinity : incoming[0].at;
    const kept = this.messages.value.filter((m) => !m.delivery && m.at < since);
    const ids = new Set(incoming.map((m) => m.id));
    const outgoing = [...this.outgoing.values()].filter((m) => !ids.has(m.id));
    this.messages.value = [...kept, ...incoming, ...outgoing].sort((a, b) => a.at - b.at);
  }

  private applyState(state: SupportState, asked: number): void {
    this.counterpartReadAt.value = ms(this.isClub ? state.player_read_at : state.club_read_at);
    this.unread.value = this.readSince(asked) ? Math.min(this.unread.value, state.unread) : state.unread;
  }

  /** This conversation was marked read after `asked` (a value of `readMarksSent`), or the mark is not confirmed yet. */
  readSince(asked: number): boolean {
    return this.lastRead > asked || !this.readConfirmed;
  }

  // MARK: The live feed

  private subscribe(): void {
    const filter = `player_id=eq.${this.player}`;
    this.channel = backend.client
      .channel(`tennis-support-${this.player}-${this.isClub ? 'club' : 'player'}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'tennis', table: 'support_messages', filter }, (change) =>
        this.applyRow(change.new as MessageRow),
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'tennis', table: 'support_messages', filter }, (change) =>
        this.applyRow(change.new as MessageRow),
      )
      .on('postgres_changes', { event: '*', schema: 'tennis', table: 'support_reads', filter }, (change) => {
        const record = change.new as Record<string, string> | undefined;
        const value = record?.[this.isClub ? 'player_read_at' : 'club_read_at'];
        if (value) this.counterpartReadAt.value = ms(value);
      })
      .subscribe((status) => {
        const wasLive = this.live.value;
        this.live.value = status === 'SUBSCRIBED';
        // Back on the feed after a gap: what came meanwhile is fetched once.
        if (this.live.value && !wasLive && this.phase.value === 'ready') void this.poll();
        this.schedulePoll();
      });
  }

  private unsubscribe(): void {
    if (this.channel) void backend.client.removeChannel(this.channel);
    this.channel = null;
    this.live.value = false;
  }

  private schedulePoll(): void {
    window.clearTimeout(this.timer);
    if (!this.running || this.live.value) return;
    const wait = document.visibilityState === 'visible' ? CHAT_POLL_MS : HIDDEN_POLL_MS;
    this.timer = window.setTimeout(async () => {
      await this.poll();
      this.schedulePoll();
    }, wait);
  }

  private applyRow(row: MessageRow): void {
    const hiddenHere = this.isClub ? row.hidden_for_club : row.hidden_for_player;
    if (row.deleted_at || hiddenHere) {
      this.forget([row.id]);
      return;
    }
    const message = this.toLocal({
      id: row.id,
      player_id: row.player_id,
      from_player: row.from_player,
      text: row.text ?? '',
      topic: row.topic ?? null,
      reply_to: row.reply_to ?? null,
      photos: row.photos ?? [],
      files: row.files ?? [],
      created_at: row.created_at,
      edited_at: row.edited_at ?? null,
    });
    const isNew = !this.messages.value.some((m) => m.id === message.id && !m.delivery);
    this.outgoing.delete(message.id);
    const others = this.messages.value.filter((m) => m.id !== message.id);
    this.messages.value = [...others, message].sort((a, b) => a.at - b.at);
    if (isNew && !message.mine) this.unread.value += 1;
  }

  private forget(ids: string[]): void {
    const gone = new Set(ids);
    this.messages.value = this.messages.value.filter((m) => !gone.has(m.id));
  }

  // MARK: Reading

  /** The other side's messages are read: their ticks turn, and the badge goes. */
  markRead(): void {
    if (this.unread.value === 0) return;
    this.unread.value = 0;
    const mark = ++readMarks;
    this.lastRead = mark;
    this.readConfirmed = false;
    // Confirmed or failed, the server's next count stands again.
    const settled = () => {
      if (this.lastRead === mark) this.readConfirmed = true;
    };
    void rpc('tennis_support_read', { p_player: this.playerParam }).then(settled, settled);
  }

  // MARK: Sending

  /** Sends what the composer holds: at once on the screen, on the server as soon as the files are up. */
  send(draft: Draft): void {
    const text = draft.text.trim();
    if (!text && !draft.photos.length && !draft.files.length) return;
    const now = Date.now();
    const message: ChatMessage = {
      id: uuid(),
      player_id: this.player,
      from_player: !this.isClub,
      text,
      topic: draft.topic,
      reply_to: draft.replyTo,
      photos: [],
      files: [],
      created_at: new Date(now).toISOString(),
      edited_at: null,
      mine: true,
      at: now,
      delivery: 'sending',
      localPhotos: draft.photos,
      localFiles: draft.files,
    };
    this.outgoing.set(message.id, message);
    this.messages.value = [...this.messages.value, message];
    void this.deliver(message);
  }

  /** Sends a plain line with a topic, as the app does for a transfer reported or a frequency asked for. */
  sendText(text: string, topic: Topic | null): void {
    this.send({ text, topic, replyTo: null, photos: [], files: [] });
  }

  retry(id: string): void {
    const message = this.outgoing.get(id);
    if (!message) return;
    this.update(id, { delivery: 'sending' });
    void this.deliver({ ...message, delivery: 'sending' });
  }

  discard(id: string): void {
    this.outgoing.delete(id);
    this.forget([id]);
  }

  private update(id: string, change: Partial<ChatMessage>): void {
    const current = this.outgoing.get(id);
    if (current) this.outgoing.set(id, { ...current, ...change });
    this.messages.value = this.messages.value.map((m) => (m.id === id ? { ...m, ...change } : m));
  }

  private async deliver(message: ChatMessage): Promise<void> {
    const folder = `${this.player}/${message.id}`;
    try {
      const photos: RemotePhoto[] = [];
      for (const photo of message.localPhotos ?? []) {
        const path = `${folder}/${photo.id}.jpg`;
        await upload(path, photo.blob, 'image/jpeg');
        photos.push({ id: photo.id, path, aspect_ratio: photo.aspect });
      }
      const files: RemoteFile[] = [];
      for (const file of message.localFiles ?? []) {
        const ext = (file.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = `${folder}/${file.id}${ext && file.name.includes('.') ? `.${ext}` : ''}`;
        await upload(path, file.file, file.file.type || 'application/octet-stream');
        files.push({ id: file.id, name: file.name, size: file.size, path });
      }
      const saved = await rpc<Message>('tennis_support_send', {
        p_id: message.id,
        p_text: message.text,
        p_topic: message.topic,
        p_reply_to: message.reply_to,
        p_photos: photos,
        p_files: files,
        p_player: this.playerParam,
      });
      this.outgoing.delete(message.id);
      // The server's copy replaces the local one; its photos keep showing from the local files meanwhile.
      const local = this.toLocal(saved ?? { ...message, photos, files });
      this.messages.value = this.messages.value
        .map((m) => (m.id === message.id ? { ...local, localPhotos: message.localPhotos } : m))
        .sort((a, b) => a.at - b.at);
      this.onSent?.(saved ?? { ...message, photos, files });
    } catch {
      this.update(message.id, { delivery: 'failed' });
    }
  }

  // MARK: Changing what was sent

  async edit(id: string, text: string): Promise<string | null> {
    const before = this.messages.value.find((m) => m.id === id);
    if (!before) return null;
    this.update(id, { text: text.trim(), edited_at: new Date().toISOString() });
    try {
      const saved = await rpc<Message>('tennis_support_edit', { p_id: id, p_text: text });
      if (saved) this.update(id, { text: saved.text, edited_at: saved.edited_at });
      return null;
    } catch (error) {
      this.update(id, { text: before.text, edited_at: before.edited_at });
      return messageOf(error);
    }
  }

  /** «Удалить у всех» for this side's own messages, «Удалить у меня» for any. */
  async remove(ids: string[], forEveryone: boolean): Promise<string | null> {
    const local = ids.filter((id) => this.outgoing.has(id));
    local.forEach((id) => this.discard(id));
    const remote = ids.filter((id) => !local.includes(id));
    if (!remote.length) return null;
    const before = this.messages.value;
    // Deleted for everyone, this side's own messages lose their photos and files on the server (the same rule as
    // tennis_support_delete): those are removed from the storage too, under this thread's folder only.
    const files = forEveryone
      ? before
          .filter((m) => remote.includes(m.id) && m.from_player === !this.isClub)
          .flatMap((m) => [...m.photos.map((p) => p.path), ...m.files.map((f) => f.path)])
          .filter((path) => path.startsWith(`${this.player}/`))
      : [];
    this.forget(remote);
    try {
      await rpc('tennis_support_delete', { p_ids: remote, p_for_everyone: forEveryone, p_player: this.playerParam });
      // A file left behind costs space, not privacy (nobody can reach it from the chat): no error for this.
      await removeFiles(files).catch(() => undefined);
      return null;
    } catch (error) {
      this.messages.value = before;
      return messageOf(error);
    }
  }
}

// MARK: The player's own conversation

/** The signed-in player's chat with the club, kept for the whole visit so the tab's badge stays true. */
export const playerChat = signal<ChatThread | null>(null);

export function openPlayerChat(player: string): ChatThread {
  if (playerChat.value?.player !== player) {
    playerChat.value?.stop();
    playerChat.value = new ChatThread(player, false);
  }
  playerChat.value.start();
  return playerChat.value;
}

export function closePlayerChat(): void {
  playerChat.value?.stop();
  playerChat.value = null;
}

export const playerUnread = computed(() => playerChat.value?.unread.value ?? 0);
