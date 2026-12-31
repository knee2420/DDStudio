import { BrowserWindow, session } from 'electron';
import { Sequencer } from '../../../base/common/async';
import { Disposable } from '../../../base/common/lifecycle';
import { AppError } from '../../ipc/common/appError';
import { CAPTURE_PAGE, type CapturedPart, type CapturePage, type CaptureRequest, type IDocumentCaptureService } from '../common/capture';

const IDLE_MS = 60_000;
const TIMEOUT_MS = 20_000;
const MAX_HEIGHT = 2000;

/** 찍는 창은 하나를 돌려 쓰고, 한동안 안 쓰면 닫는다 */
export class DocumentCaptureMainService extends Disposable implements IDocumentCaptureService {
  private window: Promise<BrowserWindow> | null = null;
  private readonly sequence = new Sequencer();
  private idle: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly url: string) {
    super();
    this.register({ dispose: () => this.close() });
  }

  capture(request: CaptureRequest, signal: AbortSignal): Promise<CapturedPart[]> {
    return this.sequence.run('capture', async () => {
      clearTimeout(this.idle);
      const timeout = AbortSignal.timeout(TIMEOUT_MS);
      const stop = AbortSignal.any([signal, timeout]);
      try {
        return await Promise.race([this.take(request, stop), new Promise<never>((_, reject) => {
          const fail = () => reject(signal.aborted ? new AppError('cancelled', '멈췄습니다') : new AppError('timeout', '문서를 그리는 데 너무 오래 걸립니다', { retryable: true }));
          if (stop.aborted) fail();
          else stop.addEventListener('abort', fail, { once: true });
        })]);
      } catch (error) {
        // 어디서 멈췄는지 모르는 창은 다시 쓰지 않는다
        this.close();
        throw AppError.from(error);
      } finally {
        this.idle = setTimeout(() => this.close(), IDLE_MS);
      }
    });
  }

  private async take(request: CaptureRequest, signal: AbortSignal): Promise<CapturedPart[]> {
    const width = Math.round(Math.min(1600, Math.max(320, request.width)));
    const window = await (this.window ??= this.open());
    window.setContentSize(width, 900);
    const call = <K extends keyof CapturePage>(method: K, ...args: Parameters<CapturePage[K]>): Promise<Awaited<ReturnType<CapturePage[K]>>> =>
      window.webContents.executeJavaScript(`${CAPTURE_PAGE}.${method}(...${JSON.stringify(args).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')})`) as never;
    const { parts } = await call('show', request);
    const captured: CapturedPart[] = [];
    for (const [index, { nodeIds, height }] of parts.entries()) {
      if (signal.aborted) break;
      const wanted = Math.min(MAX_HEIGHT, Math.max(1, Math.ceil(height)));
      window.setContentSize(width, Math.max(400, wanted + 40));
      const { y } = await call('scrollTo', index);
      const image = await window.webContents.capturePage({ x: 0, y: Math.max(0, Math.floor(y)), width, height: wanted });
      if (image.isEmpty()) throw new AppError('io_error', '문서를 찍지 못했습니다', { retryable: true });
      captured.push({ nodeIds, bytes: new Uint8Array(image.toPNG()) });
    }
    return captured;
  }

  private async open(): Promise<BrowserWindow> {
    // 바깥 페이지를 보는 창은 뺀다. 그 창이 닫힐 때마다 찍던 것을 멈추면 안 된다
    const others = BrowserWindow.getAllWindows().filter(({ webContents }) => webContents.session === session.defaultSession);
    const window = new BrowserWindow({ show: false, width: 800, height: 900, frame: false, webPreferences: { offscreen: true, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    // 이 창이 남아 있어 앱이 안 꺼지는 일이 없게 한다
    for (const other of others) other.once('closed', () => this.close());
    await window.loadURL(this.url);
    return window;
  }
  private close(): void {
    clearTimeout(this.idle);
    const opened = this.window;
    this.window = null;
    void opened?.then((window) => !window.isDestroyed() && window.destroy(), () => undefined);
  }
}
