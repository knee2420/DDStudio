import { createProcessPool, type ProcessPool } from 'process-host';
import { CrawlError, type CrawlErrorCode, type Extracted, type PageSource } from 'web-crawler/crawl';
import { onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { fromWorker } from '../../ipc/node/workerError';
import { IUtilityProcess } from '../../utilityProcess/node/utilityProcess';
import { IWebContentExtractor, type WebHit, type WebSearchEngine } from '../common/webContentExtractor';

export interface ExtractAnswer {
  extracted?: Extracted;
  failure?: { code: CrawlErrorCode; message: string };
}

/** 남이 만든 페이지를 뜯는 일이라 앱과 떨어진 일꾼에게 맡긴다 */
class WebContentExtractor extends Disposable implements IWebContentExtractor {
  private readonly pool: ProcessPool;
  private engine: WebSearchEngine | null = null;

  constructor(processes: IUtilityProcess) {
    super();
    this.pool = createProcessPool({ launch: processes.launcher('webContent'), size: 2, requestTimeoutMs: 60_000, startTimeoutMs: 30_000 });
    this.register(toDisposable(() => void this.pool.stop().catch(onUnexpectedError)));
  }
  get canSearch(): boolean {
    return this.engine !== null;
  }
  setSearchEngine(engine: WebSearchEngine): IDisposable {
    this.engine = engine;
    return toDisposable(() => {
      if (this.engine === engine) this.engine = null;
    });
  }
  async search(query: string, signal: AbortSignal): Promise<WebHit[]> {
    if (!this.engine) throw new AppError('not_found', '웹에서 찾는 곳을 아직 정하지 않았습니다', { hint: '주소를 알면 web.read로 바로 읽으세요' });
    return this.engine.search(query, signal);
  }
  async extract(source: PageSource, signal?: AbortSignal): Promise<Extracted> {
    const { failure, extracted } = await this.pool.run<ExtractAnswer>('extract', source, { signal }).catch((error: unknown) => {
      throw fromWorker(error);
    });
    if (failure) throw new CrawlError(failure.code, failure.message);
    return extracted!;
  }
}
registerSingleton(IWebContentExtractor, WebContentExtractor, [IUtilityProcess]);
