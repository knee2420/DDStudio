import type { ComponentType } from 'react';
import { z } from 'zod';
import type { ITextModel } from '../../editor/common/textModel';
import type { IDocumentView } from '../../editor/common/documentView';
import { defineCommand } from '../../platform/commands/common/commands';
import { defineSetting } from '../../platform/settings/common/settings';

export interface DocumentSideProps {
  model: ITextModel;
  /** 아직 그려지지 않았으면 null */
  view: IDocumentView | null;
}
/** 글 옆에 붙는 칸. 그 문서의 것만 보인다(목차, 서재, 노트). 창의 옆 칸은 작업 폴더 전체의 것이다 */
export interface DocumentSideDescriptor {
  id: string;
  title: string;
  order: number;
  component: ComponentType<DocumentSideProps>;
  /** 탭 이름 옆의 수 같은 것 */
  badge?: ComponentType<Pick<DocumentSideProps, 'model'>>;
  /** 이 문서에서 쓸 수 있는지. 비우면 늘 */
  canShow?(model: ITextModel): boolean;
}

const sides: DocumentSideDescriptor[] = [];
export function registerDocumentSide(side: DocumentSideDescriptor): void {
  if (sides.some(({ id }) => id === side.id)) throw new Error(`이미 있는 칸입니다: ${side.id}`);
  sides.push(side);
  sides.sort((a, b) => a.order - b.order);
}
export const getDocumentSides = (model: ITextModel): readonly DocumentSideDescriptor[] => sides.filter(({ canShow }) => canShow?.(model) ?? true);

/** 칸의 맨 위에 다른 기능이 얹는 것. 그래프가 목차 위에 놓인다 */
const sections: { side: string; id: string; component: ComponentType<DocumentSideProps> }[] = [];
export const registerDocumentSideSection = (section: (typeof sections)[number]): void => void sections.push(section);
export const getDocumentSideSections = (side: string): readonly (typeof sections)[number][] => sections.filter((section) => section.side === side);

/** 비우면 활성 탭을 접고 편다. 칸을 주면 그 칸을 편다 */
export const ShowDocumentSide = defineCommand<{ side?: string; tabId?: string } | void>('document.showSide');
export const DocumentSideState = z.object({ open: z.boolean(), side: z.string(), width: z.number().min(220).max(460) });
export type DocumentSideState = z.infer<typeof DocumentSideState>;
export const DEFAULT_DOCUMENT_SIDE: DocumentSideState = { open: false, side: 'scaffold', width: 260 };
export const DocumentSideStatesSetting = defineSetting({
  key: 'document.sides',
  title: '문서별 옆의 칸',
  schema: z.record(z.string(), DocumentSideState),
  initial: {} as Record<string, DocumentSideState>,
});
