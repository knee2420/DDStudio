import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export const IDocumentPrinter = createServiceIdentifier<IDocumentPrinter>('documentPrinter');
/** 다 갖춘 HTML 하나를 보이지 않는 창에서 인쇄해 PDF로 만든다. 그 창에서는 스크립트가 돌지 않는다 */
export interface IDocumentPrinter {
  print(html: string, signal: AbortSignal): Promise<Uint8Array>;
}
