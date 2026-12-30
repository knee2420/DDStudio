import { imageProvider } from './providers/image/index';
import { addPdfFonts, pdfProvider } from './providers/pdf/index';
import { webProvider } from './providers/web/index';
import type { ViewProvider } from './ui/RendererView';

export { addPdfFonts, imageProvider, pdfProvider, webProvider };
export type { PdfFont } from './providers/pdf/session/fonts';
export { pdfTools } from './providers/pdf/session/tools';
export { RendererView, type RendererViewProps, type ViewProvider } from './ui/RendererView';
/** 1차 출시에 넣는 보기들 */
export const DEFAULT_PROVIDERS: readonly ViewProvider[] = [pdfProvider, imageProvider, webProvider];
