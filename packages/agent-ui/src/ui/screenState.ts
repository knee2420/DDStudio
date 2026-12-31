import type { Conversation } from '../headless/conversation';
import type { ChatMessage, ConversationState, ToolRecord } from '../headless/types';

/** 화면이 보이지 않으면 그릴 차례가 오지 않는다. 이만큼 지나면 그냥 알린다 */
const LATEST_MS = 200;

export interface ScreenState {
  getState(): ConversationState;
  subscribe(listener: () => void): () => void;
}

/** 시작과 끝, 물음, 줄 세우기는 기다리지 않고 바로 보인다 */
const isUrgent = (shown: ConversationState, next: ConversationState): boolean =>
  shown.phase !== next.phase || shown.approval !== next.approval || shown.queue !== next.queue || shown.loading !== next.loading || shown.headId !== next.headId || shown.messages.length !== next.messages.length;

const screens = new WeakMap<Conversation, ScreenState>();

/** 글 조각과 도구 소식이 몰려와도 화면에는 한 프레임에 한 번만 알린다. 대화마다 하나다 */
export function screenOf(conversation: Conversation): ScreenState {
  let screen = screens.get(conversation);
  if (!screen) screens.set(conversation, (screen = createScreen(conversation)));
  return screen;
}

function createScreen(conversation: Conversation): ScreenState {
  const listeners = new Set<() => void>();
  let shown = conversation.getState();
  let stop: (() => void) | null = null;
  let cancel: (() => void) | null = null;

  const show = () => {
    cancel?.();
    cancel = null;
    shown = conversation.getState();
    for (const listener of [...listeners]) listener();
  };
  const onChange = () => {
    if (isUrgent(shown, conversation.getState())) return show();
    if (cancel) return;
    const frame = requestAnimationFrame(show);
    const timer = setTimeout(show, LATEST_MS);
    cancel = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  };
  return {
    // 듣는 곳이 없으면 묵은 것을 주지 않는다
    getState: () => (listeners.size > 0 ? shown : conversation.getState()),
    subscribe(listener) {
      if (listeners.size === 0) {
        shown = conversation.getState();
        stop = conversation.subscribe(onChange);
      }
      listeners.add(listener);
      return () => {
        if (!listeners.delete(listener) || listeners.size > 0) return;
        stop?.();
        cancel?.();
        stop = cancel = null;
      };
    },
  };
}

const indexed = new WeakMap<object, ReadonlyMap<string, unknown>>();
/** 목록은 바뀔 때마다 새것이라, 한 번 만든 찾아보기를 그 목록과 함께 둔다 */
function indexOf<T extends object>(items: readonly T[], keyOf: (item: T) => string): ReadonlyMap<string, T> {
  let index = indexed.get(items) as ReadonlyMap<string, T> | undefined;
  if (!index) indexed.set(items, (index = new Map(items.map((item) => [keyOf(item), item]))));
  return index;
}
export const findTool = (tools: readonly ToolRecord[], callId: string): ToolRecord | undefined => indexOf(tools, (tool) => tool.callId).get(callId);
export const findMessage = (messages: readonly ChatMessage[], id: string): ChatMessage | undefined => indexOf(messages, (message) => message.id).get(id);
