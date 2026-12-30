import type { Extracted, PageSource } from 'web-crawler/crawl';
import type { IDisposable } from '../../../base/common/lifecycle';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface WebHit {
  url: string;
  title: string;
  /** 앞뒤 짧은 글 */
  text: string;
}
/** 웹에서 찾는 곳. 정하지 않았으므로 갈아 끼울 수 있게 둔다 */
export interface WebSearchEngine {
  readonly name: string;
  search(query: string, signal: AbortSignal): Promise<WebHit[]>;
}

export const IWebContentExtractor = createServiceIdentifier<IWebContentExtractor>('webContentExtractor');
export interface IWebContentExtractor {
  readonly canSearch: boolean;
  setSearchEngine(engine: WebSearchEngine): IDisposable;
  search(query: string, signal: AbortSignal): Promise<WebHit[]>;
  /** 받아 둔 페이지에서 본문을 꺼낸다. 남이 만든 것이라 떨어진 일꾼이 뜯는다. 못 하면 `CrawlError` */
  extract(source: PageSource, signal?: AbortSignal): Promise<Extracted>;
}
