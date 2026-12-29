import type { ComponentType } from 'react';
import type { ITextModel } from '../common/textModel';
import type { DocumentViewHandle } from './documentViewHandle';

export interface DocumentLayerProps {
  model: ITextModel;
  view: DocumentViewHandle;
}
export interface DocumentLayer {
  id: string;
  /** top: 글 위의 막대, over: 글 위에 겹침, end: 글 끝 아래, edge: 스크롤 옆 */
  place: 'top' | 'over' | 'end' | 'edge';
  order?: number;
  component: ComponentType<DocumentLayerProps>;
}

const layers: DocumentLayer[] = [];
/** 문서 위에 얹는 것. 편집기에 붙였다 뗄 수 있다 */
export const registerDocumentLayer = (layer: DocumentLayer): void => void layers.push(layer);
export const getDocumentLayers = (place: DocumentLayer['place']): readonly DocumentLayer[] => layers.filter((layer) => layer.place === place).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
