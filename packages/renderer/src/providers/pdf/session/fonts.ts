import type { createLocalEngine } from '@embedpdf/engine';

/** 글꼴 파일(TTF·OTF). PDF에 없는 글자를 메모와 양식에 그릴 때 쓴다 */
export interface PdfFont {
  key: string;
  familyName: string;
  data: Uint8Array;
  weight?: number;
}
type Fonts = ReturnType<typeof createLocalEngine>['fonts'];

export async function addFonts(target: Fonts, fonts: readonly PdfFont[]): Promise<void> {
  for (const font of fonts) await target.addFallback(await target.register({ weight: 400, ...font }));
}
