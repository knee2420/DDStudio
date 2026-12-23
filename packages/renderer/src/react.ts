import { imageProvider } from './providers/image/index';
import { pdfProvider } from './providers/pdf/index';
import type { ViewProvider } from './ui/RendererView';

export { imageProvider, pdfProvider };
export { RendererView, type RendererViewProps, type ViewProvider } from './ui/RendererView';
/** 1차 출시에 넣는 보기들 */
export const DEFAULT_PROVIDERS: readonly ViewProvider[] = [pdfProvider, imageProvider];
