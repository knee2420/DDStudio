import type { CompletionConfirmState } from 'agent-ui';
import type { ConversationId, Uri } from 'contracts';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { InlineSession } from './inlineSession';

export const PreviousTab = defineCommand('chat.previousTab');
/** 이 문서의 표시를 모두 정리한다. 비우면 지금 문서 */
export const CompleteSessionsHere = defineCommand<{ uri: Uri } | void>('chat.completeHere');

/** 대화를 여는 첫 탭. 닫을 수 없고, 어느 대화인지는 바뀐다 */
export const MAIN_TAB = 'main';
/** 첫 탭까지 여덟 */
export const MAX_TABS = 8;

export interface TabsState {
  /** 첫 탭 뒤에 놓인 차례 */
  open: readonly ConversationId[];
  /** 본 차례. 지금 보는 것이 맨 앞이다 */
  seen: readonly string[];
}
export const NO_TABS: TabsState = { open: [], seen: [MAIN_TAB] };
export const frontOf = ({ seen }: TabsState): string => seen[0] ?? MAIN_TAB;

/** 보여 준다. 자리가 없으면 가장 오래 보지 않은 탭을 치운다 */
export function showTab(state: TabsState, key: string): TabsState {
  if (frontOf(state) === key) return state;
  const seen = [key, ...state.seen.filter((each) => each !== key)];
  let open = key === MAIN_TAB || state.open.includes(key) ? state.open : [...state.open, key];
  while (open.length > MAX_TABS - 1) {
    const oldest = [...open].sort((a, b) => orderIn(seen, b) - orderIn(seen, a))[0]!;
    open = open.filter((each) => each !== oldest);
  }
  return keepKnown({ open, seen });
}
const orderIn = (seen: readonly string[], key: string): number => (seen.includes(key) ? seen.indexOf(key) : seen.length);
const keepKnown = ({ open, seen }: TabsState): TabsState => ({ open, seen: seen.filter((key) => key === MAIN_TAB || open.includes(key)) });
/** 치운다. 보던 것이면 바로 앞에 보던 탭으로 간다 */
export function closeTab(state: TabsState, key: string): TabsState {
  if (key === MAIN_TAB || !state.open.includes(key)) return state;
  const next = keepKnown({ open: state.open.filter((each) => each !== key), seen: state.seen });
  return next.seen.length > 0 ? next : { ...next, seen: [MAIN_TAB] };
}
export const previousTab = ({ seen }: TabsState): string | null => seen[1] ?? null;

export const ISessionTabs = createServiceIdentifier<ISessionTabs>('sessionTabs');
/** 대화 칸의 탭과, 문서의 자리에 붙은 세션들. 탭을 닫아도 세션은 이어지고, 완료하면 이력으로 간다 */
export interface ISessionTabs {
  readonly tabs: IObservable<TabsState>;
  /** 완료하지 않은 것과, 완료했지만 탭으로 열어 둔 것 */
  readonly sessions: IObservable<readonly InlineSession[]>;
  readonly confirm: IObservable<CompletionConfirmState | null>;
  /** 대화 칸도 연다 */
  open(id: ConversationId): void;
  select(key: string): void;
  close(key: string): void;
  back(): void;
  /** 시킨 자리로 */
  reveal(id: ConversationId): Promise<void>;
  /** 승인을 기다리는 곳이 남았으면 먼저 묻는다. 보통의 대화면 그냥 보관한다 */
  complete(id: ConversationId): Promise<void>;
  completeHere(uri: Uri): Promise<void>;
  settle(choice: 'keep' | 'discard' | 'cancel'): Promise<void>;
}
