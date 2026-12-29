import type { Uri } from 'contracts';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';

/** 본문에 넣을 Markdown을 끌고 있을 때. 서재, AI의 답, 목차가 이것으로 끈다 */
const MARKDOWN_DRAG_TYPE = 'application/x-dd-markdown';
/** 문장 안에 들어갈 것(링크)이라는 표시. 끄는 동안에는 무엇인지 읽을 수 없고 이름만 보여서 따로 단다 */
const INLINE_DRAG_TYPE = 'application/x-dd-inline';
export const markInline = (data: DataTransfer): void => data.setData(INLINE_DRAG_TYPE, '1');
export const isInlineDrag = ({ types }: DataTransfer): boolean => types.includes(INLINE_DRAG_TYPE);

/** 본문에 놓을 Markdown을 싣는다. 링크 하나면 글자 사이에, 그 밖에는 블록 사이에 들어간다 */
export function dragMarkdown(data: DataTransfer, markdown: string): void {
  data.setData(MARKDOWN_DRAG_TYPE, markdown);
  if (/^\[[^\n]*[\])]$/.test(markdown.trim())) markInline(data);
}

/** 끌어 온 것 한 가지를 본문에 넣는 법 */
export interface DocumentDrop {
  type: string;
  /** 탭으로도 열 수 있는 것. 칸의 가장자리에 놓거나 Alt를 누르고 놓으면 본문이 받지 않는다 */
  opensTab?: boolean;
  /** 넣을 Markdown. 다른 일을 했으면 null */
  read(accessor: ServicesAccessor, data: string, to: { uri: Uri }): string | null | Promise<string | null>;
}
const drops: DocumentDrop[] = [{ type: MARKDOWN_DRAG_TYPE, read: (_, data) => data }];
export const registerDocumentDrop = (drop: DocumentDrop): void => void drops.unshift(drop);
export const findDocumentDrop = ({ types }: DataTransfer): DocumentDrop | undefined => drops.find(({ type }) => types.includes(type));
