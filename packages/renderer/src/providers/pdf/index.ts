import type { ProviderInfo } from '../../contract/types';
import type { PdfFont } from './session/fonts';

// PDF 엔진(WASM)이 커서 PDF를 처음 열 때만 불러온다
export const pdfProvider = {
  id: 'pdf',
  mimes: ['application/pdf'],
  extensions: ['pdf'],
  load: () => import('./PdfView'),
} satisfies ProviderInfo & { load: unknown };

/** 메모와 양식에 쓸 글꼴. 한글 글꼴을 주지 않으면 한글이 네모로 그려진다. PDF를 열기 전에 부른다 */
export const addPdfFonts = async (fonts: readonly PdfFont[]) => (await import('./engine')).addPdfFonts(fonts);
