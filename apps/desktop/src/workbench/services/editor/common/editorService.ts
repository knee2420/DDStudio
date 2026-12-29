import type { Anchor, SourceId, Target, TaskId, Uri } from 'contracts';
import type { Event } from '../../../../base/common/event';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { IDocumentView } from '../../../../editor/common/documentView';

export const OpenDocument = defineCommand<{ target: Pick<Target, 'uri' | 'sourceId' | 'anchor'>; beside?: boolean }, { tab: string }>('document.open');
/** 비우면 지금 문서 */
export const CloseDocument = defineCommand<{ uri: Uri } | void, { closed: boolean }>('document.close');

export interface DocumentTab {
  tabId: string;
  /** 작업 폴더의 파일이면 */
  uri: Uri | null;
  /** 작업 폴더 밖의 자료면 */
  sourceId: SourceId | null;
}
/** 이 자리로 가라. 같은 곳으로 다시 가려면 새 객체를 준다 */
export interface Reveal {
  anchor: Anchor;
}

export const IEditorService = createServiceIdentifier<IEditorService>('editorService');
export interface IEditorService {
  readonly tabs: IObservable<readonly DocumentTab[]>;
  /** event.document.activated */
  readonly active: IObservable<DocumentTab | null>;
  /** event.document.opened. 에이전트가 열었으면 by에 작업 번호 */
  readonly onDidOpen: Event<{ tab: DocumentTab; by: TaskId | null }>;
  /** event.document.closed. 그 문서의 마지막 탭이 닫혔을 때 */
  readonly onDidClose: Event<DocumentTab>;
  /** 최근 문서. 가장 최근 것이 앞 */
  readonly recent: IObservable<readonly Uri[]>;
  open(target: Pick<Target, 'uri' | 'sourceId' | 'anchor'>, options?: { beside?: boolean; background?: boolean; by?: TaskId | null; /** 이 칸의 이 자리에. 다른 칸에 열려 있어도 새로 연다 */ place?: { groupId?: string; direction: 'within' | 'left' | 'right' | 'above' | 'below' } }): Promise<string>;
  close(uri: Uri): Promise<boolean>;

  /** 탭 하나가 가야 할 자리 */
  revealOf(tabId: string): IObservable<Reveal | null>;
  /** 탭 안에서 그려진 문서. 자리를 찾고 고른 글을 읽는 데 쓴다 */
  viewOf(tabId: string): IDocumentView | null;
  /** 보고 있는 문서 */
  readonly activeView: IObservable<IDocumentView | null>;
  /** 문서를 그린 쪽이 부른다 */
  setView(tabId: string, view: IDocumentView | null): void;
}
