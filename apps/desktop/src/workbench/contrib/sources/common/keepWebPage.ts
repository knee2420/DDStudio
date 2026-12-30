import type { TaskId } from 'contracts';
import { CrawlError } from 'web-crawler/crawl';
import { AppError } from '../../../../platform/ipc/common/appError';
import type { IWebContentExtractor } from '../../../../platform/webContentExtractor/common/webContentExtractor';
import { CRAWL_ERRORS } from '../../../../platform/webCrawler/common/webCrawler';
import { restOfPage } from './pageText';
import type { ISourceHostService, SourceRecord } from './sourceHost';

/** 앱 안에서 보던 페이지를, 사람에게 보이는 그대로 사본으로 고정한다. 사이트에 다시 묻지 않는다 */
export async function keepWebPage(sources: ISourceHostService, web: IWebContentExtractor, { url: from, html, text, taskId = null }: { url: string; html: string; /** 화면에 보이는 글 전체 */ text: string; taskId?: TaskId | null }, signal: AbortSignal): Promise<SourceRecord> {
  const { page } = await web.extract({ url: from, mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(html) }, signal).catch((error: unknown) => {
    throw error instanceof CrawlError ? new AppError(CRAWL_ERRORS[error.code], error.message, { cause: error }) : error;
  });
  const { url, title, author, content } = page;
  if (content.kind !== 'text') throw new AppError('invalid', '글로 된 페이지만 담을 수 있습니다');
  const rest = restOfPage(content.markdown, text);
  // 거절이나 로그인 안내가 떠 있으면 그것이 이 페이지에 보이는 글이다. 짧다고 실패로 치지 않는다
  if (content.markdown.trim() === '' && rest.length === 0) throw new AppError('io_error', '화면에 보이는 글이 없습니다');
  return sources.describe(await sources.add({ name: `${title.slice(0, 80) || new URL(url).hostname}.md`, bytes: new TextEncoder().encode([content.markdown, ...(rest.length > 0 ? ['## 화면에 보이는 나머지 글', ...rest] : [])].join('\n\n')), title, url, author, taskId }), signal);
}
