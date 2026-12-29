import type { IDisposable } from '../../../base/common/lifecycle';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface WebHit {
  url: string;
  title: string;
  /** 앞뒤 짧은 글 */
  text: string;
}
/** 가져온 페이지. PDF 같은 파일이면 그대로 온다 */
export interface WebPage {
  /** 옮겨 간 끝의 주소 */
  url: string;
  title: string;
  author: string | null;
  published: string | null;
  content: { kind: 'text'; markdown: string } | { kind: 'file'; name: string; bytes: Uint8Array };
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
  /** 로그인이나 로봇 확인은 뚫지 않는다. 내 컴퓨터와 회사 안쪽 주소는 `denied` */
  read(url: string, signal: AbortSignal): Promise<WebPage>;
  /** 앱 안에서 보고 있는 페이지. 다시 받지 않고, 보이는 그대로에서 본문을 꺼낸다 */
  extract(page: { url: string; html: string }, signal: AbortSignal): Promise<WebPage>;
}
