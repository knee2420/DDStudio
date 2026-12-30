import type { Grant, WebCrawler } from 'web-crawler/crawl';
import { z } from 'zod';
import { registerSingleton } from '../../instantiation/common/extensions';
import { product } from '../../product/common/product';
import { IDatabase } from '../../storage/common/storage';
import { IWebContentExtractor } from '../../webContentExtractor/common/webContentExtractor';
import { IWebCrawlerHostService, IWebEngine, type WebGrants } from '../common/webCrawler';

/** 허락은 사람에게 딸린다. 작업 폴더를 바꿔도 같다 */
const ANYWHERE = '';
/** 이번 일에만 준 허락은 이만큼 지나면 지운다. 앱을 껐다 켜서 이어 하는 동안은 남아 있어야 한다 */
const KEEP_RUN_MS = 7 * 24 * 60 * 60_000;
const StoredGrant = z.object({ site: z.string(), run: z.string().nullable(), signedIn: z.boolean(), grantedAt: z.number() });

function createGrants({ records: { web_grants: table } }: IDatabase): WebGrants {
  const idOf = ({ site, run, signedIn }: Grant) => JSON.stringify([site, run, signedIn]);
  const list = async (): Promise<Grant[]> => (await table.list()).flatMap((body) => StoredGrant.safeParse(body).data ?? []);
  return {
    list,
    always: async () => (await list()).filter(({ run }) => run === null),
    async add(grant) {
      const old = (await list()).filter(({ run, grantedAt }) => run !== null && grantedAt < Date.now() - KEEP_RUN_MS);
      if (old.length > 0) await table.remove({ ids: old.map(idOf) });
      await table.put({ id: idOf(grant), workspaceId: ANYWHERE, keys: { site: grant.site }, body: grant });
    },
    remove: async (site) => void (await table.remove({ keys: { site } })),
  };
}

class WebCrawlerHostService implements IWebCrawlerHostService {
  readonly grants: WebGrants;
  private crawler: WebCrawler | undefined;

  constructor(
    database: IDatabase,
    private readonly engine: IWebEngine,
    private readonly extractor: IWebContentExtractor,
  ) {
    this.grants = createGrants(database);
  }
  async load(): Promise<WebCrawler> {
    if (this.crawler) return this.crawler;
    const { createWebCrawler } = await import('web-crawler');
    const { request, browser } = this.engine;
    // 막힌 페이지를 사용자의 브라우저로 이어 읽는 것(companion)은 잇지 않는다. 막혔으면 막혔다고 알린다
    this.crawler ??= createWebCrawler({ agentName: product.nameShort, request, browser, grants: this.grants, extract: (source) => this.extractor.extract(source) });
    return this.crawler;
  }
  gapMs(site: string): number {
    return this.crawler?.gapMs(site) ?? 0;
  }
}
registerSingleton(IWebCrawlerHostService, WebCrawlerHostService, [IDatabase, IWebEngine, IWebContentExtractor]);
