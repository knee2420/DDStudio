import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import TurndownService from 'turndown';
import { AppError } from '../../ipc/common/appError';
import type { WebPage } from '../common/webContentExtractor';
import type { FetchedPage } from './fetchPage';

/** 여기서 쓰는 만큼의 페이지 조각. 본체에는 화면의 DOM 타입이 없다 */
interface PageNode {
  readonly nodeName: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelectorAll(selector: string): Iterable<PageNode>;
}
const FILES: Readonly<Record<string, string>> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** 받은 것에서 본문만 꺼낸다. 광고와 메뉴는 버리고, 페이지의 스크립트는 돌리지 않는다 */
export function extractPage({ url, type, charset, bytes }: FetchedPage): WebPage {
  const name = decodeName(url);
  const extension = FILES[type];
  if (extension) return { url, title: name, author: null, published: null, content: { kind: 'file', name: name.toLowerCase().endsWith(`.${extension}`) ? name : `${name}.${extension}`, bytes } };
  const isHtml = type === 'text/html' || type === 'application/xhtml+xml';
  if (!isHtml && !type.startsWith('text/') && type !== 'application/json') throw new AppError('invalid', `읽을 수 없는 종류의 페이지입니다: ${type}`);
  const text = decode(bytes, charset);
  if (!isHtml) return { url, title: name, author: null, published: null, content: { kind: 'text', markdown: text } };

  const { document } = parseHTML(text);
  const meta = (...names: string[]) => names.map((key) => document.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content')?.trim()).find(Boolean) ?? null;
  const published = meta('article:published_time', 'date', 'pubdate', 'dc.date') ?? document.querySelector('time[datetime]')?.getAttribute('datetime') ?? null;
  const heading = meta('og:title') ?? (document.querySelector('title')?.textContent?.trim() || name);
  const asksPassword = document.querySelectorAll('input[type="password"]').length > 0;
  const article = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
  const body = article?.content ? parseHTML(`<!doctype html><html><body>${article.content}</body></html>`).document.body : null;
  const markdown = body ? toMarkdown(body as unknown as HTMLElement, url) : '';
  if (markdown.length < 80) throw asksPassword ? new AppError('needs_login', '로그인해야 본문이 보이는 페이지입니다') : new AppError('io_error', '본문을 찾지 못했습니다. 화면에서만 그려지는 페이지일 수 있습니다');
  return { url, title: article?.title?.trim() || heading, author: article?.byline?.trim() || meta('author'), published, content: { kind: 'text', markdown } };
}

function toMarkdown(body: HTMLElement, base: string): string {
  const service = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  service.addRule('image', { filter: 'img', replacement: (_, node) => ((node as unknown as PageNode).getAttribute('alt')?.trim() ? `(그림: ${(node as unknown as PageNode).getAttribute('alt')!.trim()})` : '') });
  service.addRule('link', {
    filter: (node) => (node as unknown as PageNode).nodeName === 'A',
    replacement: (content, node) => {
      const href = (node as unknown as PageNode).getAttribute('href');
      const target = href && URL.parse(href, base);
      return !content.trim() || !target || !/^https?:$/.test(target.protocol) ? content : `[${content.trim()}](${target.href.replaceAll(')', '%29')})`;
    },
  });
  service.addRule('table', {
    filter: 'table',
    replacement: (_, node) => {
      const rows = [...(node as unknown as PageNode).querySelectorAll('tr')].map((row) => [...row.querySelectorAll('th,td')].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').replaceAll('|', '\\|').trim()));
      const width = Math.max(0, ...rows.map((row) => row.length));
      if (width === 0) return '';
      const line = (cells: string[]) => `| ${Array.from({ length: width }, (__, index) => cells[index] ?? '').join(' | ')} |`;
      return `\n\n${[line(rows[0]!), line(Array<string>(width).fill('---')), ...rows.slice(1).map(line)].join('\n')}\n\n`;
    },
  });
  return service.turndown(body).replace(/\n{3,}/g, '\n\n').trim();
}

function decode(bytes: Uint8Array, charset: string | null): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const label = charset ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
function decodeName(address: string): string {
  const { hostname, pathname } = new URL(address);
  const last = pathname.split('/').filter(Boolean).at(-1);
  if (!last) return hostname;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
