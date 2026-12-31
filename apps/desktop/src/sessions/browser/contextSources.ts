import type { ContextItem, OpenPage, Uri } from 'contracts';
import type { ComponentType } from 'react';
import type { z } from 'zod';
import type { IObservable } from '../../base/common/observable';
import { createServiceIdentifier, type ServicesAccessor } from '../../platform/instantiation/common/instantiation';
import type { ContextContribution, ContextValues, SentContext } from '../services/contextSources/common/contextSources';

/** 에이전트가 볼 것을 내놓는 출처. 등록하면 입력창 위에 칩이 생기고 맡길 일에 들어간다. 대화 화면은 누가 있는지 모른다 */
export interface ContextSource<T = any> {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly icon: string;
  readonly order: number;
  readonly schema: z.ZodType<T>;
  readonly initial: T;
  /** 칩에 보일 짧은 글 */
  summarize(accessor: ServicesAccessor, value: T): string;
  /** 에이전트에게 실제로 켜져 있는지 (칩 강조 표시 기준) */
  isActive?(accessor: ServicesAccessor, value: T): boolean;
  /** 짧은 글이 값 말고도 달라질 때. 늘 같은 것을 돌려준다 */
  readonly changes?: (accessor: ServicesAccessor) => IObservable<unknown>;
  /** 칩을 누르면 펴진다 */
  readonly Panel: ComponentType<{ value: T; onChange: (value: T) => void }>;
  /** 보낼 때 부른다 */
  resolve(accessor: ServicesAccessor, value: T): ContextContribution;
  /** 지금 열린 웹 탭 모두. 고르지 않은 것도 든다. 웹 탭을 맡은 출처만 둔다 */
  openPages?(accessor: ServicesAccessor): readonly OpenPage[];
  /** 입력칸의 조각을 대화 내내 두기. 받는 출처만 둔다 */
  pin?(value: T, item: ContextItem): T;
  /** 파일을 옮기거나 지웠을 때. 지웠으면 null이 온다 */
  followFiles?(value: T, moved: (uri: Uri) => Uri | null): T;
}

const hmrData = import.meta.hot?.data as { sources?: ContextSource[] } | undefined;
const sources: ContextSource[] = hmrData?.sources ?? [];
import.meta.hot?.dispose((data: { sources?: ContextSource[] }) => {
  data.sources = sources;
});

export function registerContextSource<T>(source: ContextSource<T>): void {
  const existing = sources.findIndex(({ id }) => id === source.id);
  if (existing >= 0) {
    if (!import.meta.hot) throw new Error(`이미 있는 출처입니다: ${source.id}`);
    sources[existing] = source;
  } else {
    sources.push(source);
  }
  sources.sort((a, b) => a.order - b.order);
}
export const getContextSources = (): readonly ContextSource[] => sources;

export const IContextSourcesService = createServiceIdentifier<IContextSourcesService>('contextSourcesService');
/** 대화마다 고른 값. 새 대화는 마지막에 고른 값에서 시작한다 */
export interface IContextSourcesService {
  readonly values: IObservable<ContextValues>;
  /** 보고 있는 대화가 바뀌었다 */
  open(conversationId: string | null): void;
  valueOf<T>(source: ContextSource<T>): T;
  isInitial(source: ContextSource): boolean;
  set<T>(source: ContextSource<T>, value: T): void;
  /** 조각을 받을 출처가 없으면 false */
  pin(item: ContextItem): boolean;
  /** 보낼 것. 부르면 그 대화의 값이 정해져, 다른 대화에서 바꿔도 따라 바뀌지 않는다 */
  take(): SentContext;
  /** 지금 보내면 갈 것. 값을 정하지 않고 보기만 한다 */
  peek(): SentContext;
  /** 전에 보낸 웹 탭을 지금 열린 탭에 다시 잇는다. 이을 탭이 없는 것은 closed로 온다 */
  relinkPages(pages: readonly OpenPage[]): { pages: OpenPage[]; closed: OpenPage[] };
}
