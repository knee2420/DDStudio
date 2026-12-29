import { createProcessPool, type ProcessPool } from 'process-host';
import { onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { registerSingleton } from '../../instantiation/common/extensions';
import { fromWorker } from '../../ipc/node/workerError';
import { IUtilityProcess } from '../../utilityProcess/node/utilityProcess';
import { IDocumentReader, type ConvertedFile, type FileDescription, type RawPiece, type ReadableFile } from '../common/documentReader';

/** 일꾼 둘에게 나눠 맡긴다. 하나가 죽어도 앱은 그대로다 */
class DocumentReader extends Disposable implements IDocumentReader {
  private readonly pool: ProcessPool;

  constructor(processes: IUtilityProcess) {
    super();
    this.pool = createProcessPool({ launch: processes.launcher('documentReader'), size: 2, requestTimeoutMs: 120_000, startTimeoutMs: 30_000 });
    this.register(toDisposable(() => void this.pool.stop().catch(onUnexpectedError)));
  }

  describe(file: ReadableFile, signal?: AbortSignal): Promise<FileDescription> {
    return this.run('describe', { file }, signal);
  }
  readPieces(file: ReadableFile, pages: readonly number[], signal?: AbortSignal): Promise<{ page: number; pieces: RawPiece[] }[]> {
    return this.run('readPieces', { file, pages }, signal);
  }
  readText(file: ReadableFile, signal?: AbortSignal): Promise<string> {
    return this.run('readText', { file }, signal);
  }
  async convert(path: string, signal?: AbortSignal): Promise<ConvertedFile> {
    const { markdown, images } = await this.run<ConvertedFile>('convert', { path }, signal);
    return { markdown, images: images.map(({ id, name, bytes }) => ({ id, name, bytes: new Uint8Array(bytes) })) };
  }
  async pageImage(file: ReadableFile, page: number, width: number, signal?: AbortSignal): Promise<Uint8Array> {
    return new Uint8Array(await this.run<Uint8Array>('pageImage', { file, page, width }, signal));
  }

  private async run<T>(name: string, params: unknown, signal?: AbortSignal): Promise<T> {
    try {
      // 큰 PDF의 한 쪽은 몇 초 걸릴 수 있다. 그동안 멈춘 것으로 보지 않는다
      return await this.pool.run<T>(name, params, { ...(signal && { signal }), mayBlockMs: 60_000 });
    } catch (error) {
      throw fromWorker(error);
    }
  }
}
registerSingleton(IDocumentReader, DocumentReader, [IUtilityProcess]);
