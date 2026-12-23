import type { ProviderInfo } from '../../contract/types';

// PDF 엔진(WASM)이 커서 PDF를 처음 열 때만 불러온다
export const pdfProvider = {
  id: 'pdf',
  mimes: ['application/pdf'],
  extensions: ['pdf'],
  load: () => import('./PdfView'),
} satisfies ProviderInfo & { load: unknown };
