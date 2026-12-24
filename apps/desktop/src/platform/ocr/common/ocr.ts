import type { Region } from 'contracts';
import type { IDisposable } from '../../../base/common/lifecycle';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface RecognizedText {
  text: string;
  kind: 'sentence' | 'cell' | 'heading';
  /** 줄마다의 자리 */
  regions: Region[];
  /** 0에서 1 */
  sure: number;
}
/** 글자를 인식하는 엔진. 무엇을 쓸지는 정하지 않았으므로 갈아 끼울 수 있게 둔다 */
export interface OcrEngine {
  readonly name: string;
  recognize(image: Uint8Array, signal: AbortSignal): Promise<RecognizedText[]>;
}

export const IOcrService = createServiceIdentifier<IOcrService>('ocrService');
export interface IOcrService {
  /** 엔진이 꽂혀 있는지. 없으면 글이 없는 쪽은 「못 읽음」으로 남는다 */
  readonly available: boolean;
  setEngine(engine: OcrEngine): IDisposable;
  recognize(image: Uint8Array, signal: AbortSignal): Promise<RecognizedText[]>;
}
