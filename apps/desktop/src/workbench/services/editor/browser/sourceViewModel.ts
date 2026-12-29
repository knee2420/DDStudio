import type { Anchor, MarkLabel, SourceId, Uri } from 'contracts';
import type { ComponentType } from 'react';
import type { IObservable } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 원문 위의 표시 하나. 무엇을 뜻하는지는 낸 쪽만 안다 */
export interface SourceMark {
  id: string;
  anchor: Anchor;
  tone: MarkLabel['tone'];
  shape: MarkLabel['shape'];
  label: string;
}
/** 원문 하나에 얹을 것 */
export interface SourceViewModel {
  readonly marks: IObservable<{ marks: readonly SourceMark[]; active: string | null }>;
  onMarkClick(id: string): void;
}
export interface SourceViewInfo {
  title: string;
  format: string;
}
/** 원문 위에 얹는 한 겹. 기능마다 하나씩 더한다. 틀은 마킹이 무엇인지 모른다 */
export interface SourceMarkLayer {
  marksOf(uri: Uri | null, sourceId: SourceId | null): IObservable<readonly SourceMark[]>;
  readonly active: IObservable<string | null>;
  onClick(id: string): void;
  readonly toolbar: ComponentType<{ uri: Uri | null; sourceId: SourceId | null; view: IDocumentView | null }>;
}
export const ISourceViewModels = createServiceIdentifier<ISourceViewModels>('sourceViewModels');
export interface ISourceViewModels {
  /** 작업 폴더 밖 자료의 이름과 형식. 아직 모르면 null */
  infoOf(sourceId: SourceId): IObservable<SourceViewInfo | null>;
  modelOf(uri: Uri | null, sourceId: SourceId | null): SourceViewModel;
  readonly toolbars: readonly SourceMarkLayer['toolbar'][];
  /** 자료 기능이 켜질 때 넣는다 */
  setInfo(infoOf: ISourceViewModels['infoOf']): void;
  /** 원문 머리 아래에 막대를 하나 더 */
  addToolbar(toolbar: SourceMarkLayer['toolbar']): void;
  /** 기능이 켜질 때 넣는다. 나중에 넣은 것이 위에 그려진다 */
  addLayer(layer: SourceMarkLayer): void;
}

/** 쪽이 없는 자료를 그리는 것. 형식마다 하나씩 넣는다. 없으면 renderer가 그린다 */
export type SourceBody = ComponentType<{ uri: Uri | null; sourceId: SourceId | null; viewUri: Uri; model: SourceViewModel; onView: (view: IDocumentView | null) => void }>;
const bodies = new Map<string, SourceBody>();
export const registerSourceBody = (format: string, body: SourceBody): void => void bodies.set(format, body);
export const getSourceBody = (format: string): SourceBody | undefined => bodies.get(format);
