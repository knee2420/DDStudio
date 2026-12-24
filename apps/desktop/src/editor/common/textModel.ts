import type { TaskId, Uri } from 'contracts';
import type { Event } from '../../base/common/event';

export interface TextChange {
  text: string;
  previous: string;
  /** person: 사람이 고침, agent: 에이전트가 고침, file: 파일이 바깥에서 바뀜, review: 승인하거나 거절함 */
  origin: 'person' | 'agent' | 'file' | 'review';
  by: TaskId | null;
  /** 고친 화면. 그 화면은 이미 새 글을 보이고 있으므로 다시 그리지 않는다 */
  view: object | null;
}

/** 열린 문서의 글. 화면이 몇 개든 하나뿐이고, 화면이 없어도 있을 수 있다 */
export interface ITextModel {
  readonly uri: Uri;
  readonly text: string;
  readonly onDidChange: Event<TextChange>;
  setText(text: string, change: Pick<TextChange, 'origin'> & Partial<Pick<TextChange, 'by' | 'view'>>): void;
}
