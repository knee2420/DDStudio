export interface ExportAsset {
  bytes: Uint8Array;
  /** `image/png`처럼 */
  type: string;
  width?: number;
  height?: number;
}
/** 문서 하나. 책으로 묶으면 한 장이 된다 */
export interface ExportChapter {
  title: string;
  markdown: string;
}
export interface ExportInput {
  title: string;
  author: string | null;
  language: string;
  chapters: readonly ExportChapter[];
  /** 글에 적힌 그림. 없으면 null */
  /** 수식을 MathML로. 비우면 적힌 그대로 남는다 */
  renderMath?(tex: string, isBlock: boolean): string;
  readAsset(target: string, chapter: number): Promise<ExportAsset | null>;
}
export type Paper = 'A4' | 'Letter' | 'B5';
