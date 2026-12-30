import type { CompletionState } from 'inline-completion';
import type { IObservable } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import type { WritingGuide } from '../../../services/writingGuides/common/writingGuides';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 열려 있는 문서에서 이어 쓸 글을 부탁하는 길. 다른 기능도 이것으로 회색 제안을 띄운다 */
export interface ISuggesting {
  readonly completion: IObservable<CompletionState>;
  /** 말이 있으면 그 말대로 쓴다. 자료를 주면 문서의 서재 대신 그것만 읽는다. title은 「작업」에 보일 이름이고, 비우면 시킨 말이다. 커서를 둘 수 없는 때면 던진다 */
  suggest(instruction?: string, materials?: WritingGuide['materials'], title?: string): Promise<void>;
  /** 이미 있는 글을 회색 제안으로 띄운다. 커서를 둘 수 없는 때면 던진다 */
  offer(text: string): void;
}
export const IWritingSessions = createServiceIdentifier<IWritingSessions>('writingSessions');
export interface IWritingSessions<T extends ISuggesting = ISuggesting> {
  /** 이 문서의 것. 쓸 수 없는 문서면 null */
  of(view: IDocumentView): T | null;
}
