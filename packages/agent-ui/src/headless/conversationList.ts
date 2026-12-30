import type { Conversation } from './conversation';
import type { Phase } from './types';

export interface ConversationSummary {
  id: string;
  /** 비어 있으면 아직 이름이 없다 */
  title: string;
  archived: boolean;
  /** 다른 대화를 보는 동안에도 계속 바뀐다 */
  phase: Phase;
  /** 마지막 활동 시각 (epoch ms) */
  updatedAt: number;
  /** 상단 고정 여부 */
  pinned: boolean;
  /** 미확인 새 응답 도착 여부 */
  unread: boolean;
  /** 세션 종류 ('chat' | 'subagent' | 'inline' | 'background' 등) */
  kind: string;
  /** 부모 세션 ID (최상위면 '') */
  parentId: string;
  /** 연결된 대상 주소(문서 등, 없으면 '') */
  targetUri: string;
  /** 확장 메타데이터 */
  metadata: Record<string, unknown>;
}

export type SavedConversationSummary = Pick<ConversationSummary, 'id' | 'title' | 'archived'> &
  Partial<Omit<ConversationSummary, 'id' | 'title' | 'archived' | 'phase'>>;

export interface ConversationListState {
  currentId: string;
  items: readonly ConversationSummary[];
}

export interface ConversationList {
  getState(): ConversationListState;
  subscribe(listener: () => void): () => void;
  /** 지금 보는 대화 */
  current(): Conversation;
  /** 특정 ID의 대화 인스턴스를 연다 (목록 선택은 바꾸지 않는다) */
  get(id: string): Conversation;
  /** 빈 대화가 있으면 그것을 쓴다 */
  create(): void;
  /** 앱이 만든 대화를 목록에 넣는다. 보고 있는 대화는 바뀌지 않는다 */
  add(item: SavedConversationSummary): void;
  /** 가리키는 곳과 덧붙인 정보를 바꾼다 */
  update(id: string, patch: Partial<Pick<ConversationSummary, 'targetUri' | 'metadata'>>): void;
  open(id: string): void;
  rename(id: string, title: string): void;
  pin(id: string, pinned: boolean): void;
  markUnread(id: string, unread: boolean): void;
  archive(id: string): void;
  unarchive(id: string): void;
  /** 실행 중이면 멈추고 지운다. 되돌릴 수 없다 */
  remove(id: string): void;
}

export interface ConversationListOptions {
  /** 대화를 처음 열 때 부른다. 저장해 둔 대화면 여기서 내용을 채운다 */
  load(id: string): Conversation;
  createId(): string;
  /** 저장해 둔 목록. 최근 것이 앞에 온다 */
  saved?: readonly SavedConversationSummary[];
}

const TITLE_LENGTH = 40;

const toSummary = (item: SavedConversationSummary, now: number): ConversationSummary => ({
  id: item.id,
  title: item.title,
  archived: item.archived,
  phase: 'idle',
  updatedAt: item.updatedAt ?? now,
  pinned: item.pinned ?? false,
  unread: item.unread ?? false,
  kind: item.kind ?? 'chat',
  parentId: item.parentId ?? '',
  targetUri: item.targetUri ?? '',
  metadata: item.metadata ?? {},
});

/** 저절로 열어도 되는 대화. 다른 데에 딸린 것은 사람이 열 때만 보인다 */
const isMain = ({ archived, kind }: ConversationSummary): boolean => !archived && kind === 'chat';
const orderItems = (items: readonly ConversationSummary[]): ConversationSummary[] =>
  [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

export function createConversationList({ load, createId, saved = [] }: ConversationListOptions): ConversationList {
  const opened = new Map<string, { conversation: Conversation; close: () => void; lastCount: number }>();
  const listeners = new Set<() => void>();
  const boot = Date.now();
  let state: ConversationListState = {
    currentId: '',
    items: saved.map((item, idx) => toSummary(item, boot - idx)),
  };

  const update = (patch: Partial<ConversationListState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const patchItem = (id: string, patch: Partial<ConversationSummary>, reorder = false) => {
    const next = state.items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    update({ items: reorder ? orderItems(next) : next });
  };

  const get = (id: string): Conversation => {
    const known = opened.get(id);
    if (known) return known.conversation;
    const conversation = load(id);
    const entry: { conversation: Conversation; close: () => void; lastCount: number } = {
      conversation,
      close: () => undefined,
      lastCount: conversation.getState().messages.length,
    };
    entry.close = conversation.subscribe(() => {
      const item = state.items.find((other) => other.id === id);
      if (!item) return;
      const { phase, messages } = conversation.getState();
      const first = item.title ? undefined : messages[0]?.parts[0];
      const title = first?.type === 'text' ? first.text.slice(0, TITLE_LENGTH) : item.title;
      const grew = messages.length > entry.lastCount;
      entry.lastCount = messages.length;
      const finishedInBackground = item.phase !== 'idle' && phase === 'idle' && id !== state.currentId;
      const unread = finishedInBackground ? true : item.unread;
      const updatedAt = grew || finishedInBackground ? Date.now() : item.updatedAt;
      // 글자가 들어올 때마다 목록을 다시 그리지 않는다
      if (phase !== item.phase || title !== item.title || unread !== item.unread || updatedAt !== item.updatedAt) {
        patchItem(id, { phase, title, unread, updatedAt }, grew || finishedInBackground);
      }
    });
    opened.set(id, entry);
    return conversation;
  };
  const isEmpty = (id: string) => get(id).getState().tree.length === 0;

  const blank = (): ConversationSummary => ({
    id: createId(),
    title: '',
    archived: false,
    phase: 'idle',
    updatedAt: Date.now(),
    pinned: false,
    unread: false,
    kind: 'chat',
    parentId: '',
    targetUri: '',
    metadata: {},
  });

  const create = () => {
    const current = state.items.find((item) => item.id === state.currentId);
    if (current && !current.archived && current.kind === 'chat' && isEmpty(current.id)) return;
    const unused = state.items.find((item) => item.kind === 'chat' && !item.archived && item.title === '' && opened.has(item.id) && isEmpty(item.id));
    if (unused) return update({ currentId: unused.id });
    const item = blank();
    update({ currentId: item.id, items: orderItems([item, ...state.items]) });
  };
  /** 보던 대화가 목록에서 빠지면 남은 것 중 첫째를 연다. 없으면 새로 만든다 */
  const leave = (id: string, items: readonly ConversationSummary[]) => {
    if (id !== state.currentId) return update({ items });
    const next = items.find(isMain);
    if (next) return update({ items, currentId: next.id });
    const item = blank();
    update({ items: [item, ...items], currentId: item.id });
  };

  const first = state.items.find(isMain);
  if (first) state = { ...state, currentId: first.id };
  else create();

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    current: () => get(state.currentId),
    get,
    create,
    add(item) {
      if (state.items.some(({ id }) => id === item.id)) return;
      update({ items: orderItems([toSummary(item, Date.now()), ...state.items]) });
    },
    update: (id, patch) => patchItem(id, patch),
    open(id) {
      const target = state.items.find((item) => item.id === id);
      if (!target) return;
      if (target.unread) {
        update({ currentId: id, items: state.items.map((item) => (item.id === id ? { ...item, unread: false } : item)) });
      } else {
        update({ currentId: id });
      }
    },
    rename: (id, title) => {
      if (title.trim()) patchItem(id, { title: title.trim() });
    },
    pin: (id, pinned) => patchItem(id, { pinned }, true),
    markUnread: (id, unread) => patchItem(id, { unread }),
    archive: (id) => leave(id, state.items.map((item) => (item.id === id ? { ...item, archived: true } : item))),
    unarchive: (id) => patchItem(id, { archived: false }, true),
    remove(id) {
      const known = opened.get(id);
      known?.close();
      known?.conversation.cancel();
      opened.delete(id);
      leave(id, state.items.filter((item) => item.id !== id));
    },
  };
}
