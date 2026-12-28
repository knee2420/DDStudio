import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IOcrService, type OcrEngine, type RecognizedText } from '../common/ocr';

class OcrService implements IOcrService {
  private engine: OcrEngine | null = null;
  get available(): boolean {
    return this.engine !== null;
  }
  setEngine(engine: OcrEngine): IDisposable {
    this.engine = engine;
    return toDisposable(() => {
      if (this.engine === engine) this.engine = null;
    });
  }
  async recognize(image: Uint8Array, signal: AbortSignal): Promise<RecognizedText[]> {
    if (!this.engine) throw new AppError('not_found', '글자를 인식하는 엔진을 아직 정하지 않았습니다');
    return this.engine.recognize(image, signal);
  }
}
registerSingleton(IOcrService, OcrService, []);
