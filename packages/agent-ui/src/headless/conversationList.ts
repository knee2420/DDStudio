import type { Conversation } from './conversation';
import type { Phase } from './types';

export interface ConversationSummary {
  id: string;
  /** 비어 있으면 아직 이름이 없다 */
  title: string;
  archived: boolean;
  /** 다른 대화를 보는 동안에도 계속 바뀐다 */
  phase: Phase;
}

export interface ConversationListState {
  currentId: string;
  items: readonly ConversationSummary[];
}

export interface ConversationList {
  getState(): ConversationListState;
  subscribe(listener: () => void): () => void;
  /** 지금 보는 대화 */
  current(): Conversation;
  /** 빈 대화를 보고 있으면 그대로 쓴다 */
  create(): void;
  open(id: string): void;
  rename(id: string, title: string): void;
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
  saved?: readonly Omit<ConversationSummary, 'phase'>[];
}

const TITLE_LENGTH = 40;

export function createConversationList({ load, createId, saved = [] }: ConversationListOptions): ConversationList {
  const opened = new Map<string, { conversation: Conversation; close: () => void }>();
  const listeners = new Set<() => void>();
  let state: ConversationListState = { currentId: '', items: saved.map((item) => ({ ...item, phase: 'idle' })) };

  const update = (patch: Partial<ConversationListState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const patchItem = (id: string, patch: Partial<ConversationSummary>) =>
    update({ items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)) });

  const get = (id: string): Conversation => {
    const known = opened.get(id);
    if (known) return known.conversation;
    const conversation = load(id);
    const close = conversation.subscribe(() => {
      const item = state.items.find((other) => other.id === id);
      if (!item) return;
      const { phase, messages } = conversation.getState();
      const first = item.title ? undefined : messages[0]?.parts[0];
      const title = first?.type === 'text' ? first.text.slice(0, TITLE_LENGTH) : item.title;
      // 글자가 들어올 때마다 목록을 다시 그리지 않는다
      if (phase !== item.phase || title !== item.title) patchItem(id, { phase, title });
    });
    opened.set(id, { conversation, close });
    return conversation;
  };
  const isEmpty = (id: string) => get(id).getState().tree.length === 0;

  const blank = (): ConversationSummary => ({ id: createId(), title: '', archived: false, phase: 'idle' });

  const create = () => {
    const current = state.items.find((item) => item.id === state.currentId);
    if (current && !current.archived && isEmpty(current.id)) return;
    const item = blank();
    update({ currentId: item.id, items: [item, ...state.items] });
  };
  /** 보던 대화가 목록에서 빠지면 남은 것 중 첫째를 연다. 없으면 새로 만든다 */
  const leave = (id: string, items: readonly ConversationSummary[]) => {
    if (id !== state.currentId) return update({ items });
    const next = items.find((item) => !item.archived);
    if (next) return update({ items, currentId: next.id });
    const item = blank();
    update({ items: [item, ...items], currentId: item.id });
  };

  const first = state.items.find((item) => !item.archived);
  if (first) state = { ...state, currentId: first.id };
  else create();

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    current: () => get(state.currentId),
    create,
    open(id) {
      if (state.items.some((item) => item.id === id)) update({ currentId: id });
    },
    rename: (id, title) => {
      if (title.trim()) patchItem(id, { title: title.trim() });
    },
    archive: (id) => leave(id, state.items.map((item) => (item.id === id ? { ...item, archived: true } : item))),
    unarchive: (id) => patchItem(id, { archived: false }),
    remove(id) {
      const known = opened.get(id);
      known?.close();
      known?.conversation.cancel();
      opened.delete(id);
      leave(id, state.items.filter((item) => item.id !== id));
    },
  };
}
