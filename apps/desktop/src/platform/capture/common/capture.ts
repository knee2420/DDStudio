import type { Uri } from 'contracts';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface CaptureRequest {
  uri: Uri;
  text: string;
  width: number;
  /** 볼 블록. 비우면 맨 앞 */
  nodeIds: readonly string[];
}
/** 한 장에 함께 담긴 블록들 */
export interface CapturedPart {
  nodeIds: string[];
  bytes: Uint8Array;
}
export const IDocumentCaptureService = createServiceIdentifier<IDocumentCaptureService>('documentCaptureService');
/** 문서를 보이지 않는 창에 그려서 찍는다. 사람이 보던 화면은 건드리지 않는다 */
export interface IDocumentCaptureService {
  capture(request: CaptureRequest, signal: AbortSignal): Promise<CapturedPart[]>;
}

/** 찍는 화면이 내놓는 것. 본체가 부른다 */
export interface CapturePage {
  /** 다 그리고 나서, 찍을 자리의 수를 알린다 */
  show(request: CaptureRequest): Promise<{ parts: { nodeIds: string[]; height: number }[] }>;
  /** 그 자리를 창의 맨 위로 올린다 */
  scrollTo(index: number): Promise<{ y: number }>;
}
export const CAPTURE_PAGE = 'ddCapture';
