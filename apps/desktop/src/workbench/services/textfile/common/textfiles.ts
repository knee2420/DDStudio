import type { Uri, Version } from 'contracts';
import type { MergeResult } from 'version-control';
import type { Event } from '../../../../base/common/event';
import type { IObservable } from '../../../../base/common/observable';
import type { ITextModel, TextChange } from '../../../../editor/common/textModel';
import type { IDisposable } from '../../../../base/common/lifecycle';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** state.document. 저장됨 · 고침 · 저장 중 · 충돌, 그리고 파일이 없어짐 */
export type TextFileStatus =
  | { kind: 'saved' | 'edited' | 'saving' | 'deleted' }
  /** 써 보았지만 안 됨. 글은 그대로 들고 있다 */
  | { kind: 'failed'; error: unknown }
  /** 바깥에서 같은 곳을 고침. 사람이 고른다 */
  | { kind: 'conflict'; merge: MergeResult; external: { content: string; version: Version } };

export interface ITextFileModel extends ITextModel {
  readonly status: IObservable<TextFileStatus>;
  /** 디스크에서 읽은 때의 버전. 아직 파일이 없으면 null */
  readonly version: Version | null;
  /**
   * 파일에 들어가야 할 글. 승인 대기가 있으면 보이는 글과 다르다.
   * 승인하기 전의 글은 파일에 쓰지 않는다
   */
  readonly fileText: string;
  /** null이면 보이는 글이 그대로 파일에 들어간다 */
  readonly baseline: string | null;
  setBaseline(text: string | null): void;
}

export interface TextFileReference extends IDisposable {
  readonly model: ITextFileModel;
}

export const ITextFileService = createServiceIdentifier<ITextFileService>('textFileService');
export interface ITextFileService {
  /** event.document.changed */
  readonly onDidChange: Event<TextChange & { uri: Uri }>;
  /** event.document.saved */
  readonly onDidSave: Event<{ uri: Uri; version: Version }>;
  readonly onDidOpen: Event<ITextFileModel>;
  /** 문서의 글을 잡는다. 다 쓰면 놓는다. 모두 놓으면 저장하고 치운다 */
  acquire(uri: Uri): Promise<TextFileReference>;
  /** 열려 있는 것만 */
  get(uri: Uri): ITextFileModel | undefined;
  readonly models: readonly ITextFileModel[];
  /** 지금 저장한다. 기다리는 것이 없으면 그대로 끝난다 */
  save(uri: Uri): Promise<Version>;
  /** 모두 저장한다. 하나라도 안 되면 false */
  saveAll(): Promise<boolean>;
  /** 충돌을 사람이 고른 글로 푼다 */
  resolveConflict(uri: Uri, text: string): Promise<void>;
  /** 쓰던 글을 버리고 파일의 글로 */
  discard(uri: Uri): Promise<void>;
}
