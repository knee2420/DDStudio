import { BrowserWindow } from 'electron';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Sequencer } from '../../../base/common/async';
import { AppError } from '../../ipc/common/appError';
import type { IDocumentPrinter } from '../common/documentPrinter';

const TIMEOUT_MS = 60_000;
const FOOTER = '<div style="width:100%;text-align:center;font-size:8px;color:#8c959f"><span class="pageNumber"></span></div>';

export class DocumentPrinterMainService implements IDocumentPrinter {
  private readonly sequence = new Sequencer();

  print(html: string, signal: AbortSignal): Promise<Uint8Array> {
    return this.sequence.run('print', async () => {
      signal.throwIfAborted();
      // 그림까지 담은 글은 주소로 넘기기에 너무 길다
      const folder = await mkdtemp(join(tmpdir(), 'ddstudio-print-'));
      const window = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
      try {
        window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        const file = join(folder, 'document.html');
        await writeFile(file, html, 'utf8');
        const stop = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
        const stopped = new Promise<never>((_, reject) => stop.addEventListener('abort', () => reject(signal.aborted ? new AppError('cancelled', '멈췄습니다') : new AppError('timeout', 'PDF를 만드는 데 너무 오래 걸립니다', { retryable: true })), { once: true }));
        const printed = window.loadFile(file).then(() => window.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: FOOTER, generateTaggedPDF: true, generateDocumentOutline: true }));
        return new Uint8Array(await Promise.race([printed, stopped]));
      } finally {
        window.destroy();
        await rm(folder, { recursive: true, force: true });
      }
    });
  }
}
