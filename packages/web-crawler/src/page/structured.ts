import { parseHTML } from 'linkedom';
import { cleanUrl } from '../core/address';
import type { FrameSnapshot, StructuredItem, StructuredPage, StructuredTable } from '../core/types';

const whole = (text: string) => (/<body[\s>]/i.test(text) ? text : `<!doctype html><html><head></head><body>${text.replace(/<!doctype[^>]*>|<\/?(html|head)(\s[^>]*)?>/gi, '')}</body></html>`);
const clean = (text: string | null | undefined, max = 260) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const PAGINATION_LABEL = /^(다음|이전|next|prev|previous|더\s*보기|more|\d{1,3})$/i;
const PAGINATION_QUERY = /[?&](page|p|start|offset|pn|cursor)=/i;
const SEARCH_PATH = /search|query|find|results?|검색/i;
const IGNORE_LINK = /^(처음|홈|home|로그인|로그아웃|login|logout|sign\s*in|sign\s*out|닫기|메뉴)$/i;

function resolveHref(raw: string | null, base: string): string | null {
  if (!raw) return null;
  try {
    return cleanUrl(raw, base);
  } catch {
    return null;
  }
}

function extractTables(doc: Document): StructuredTable[] {
  const tables: StructuredTable[] = [];
  for (const table of doc.querySelectorAll('table')) {
    if (table.closest('nav, header, footer')) continue;
    const caption = clean(table.querySelector('caption')?.textContent, 120) || null;
    const trList = [...table.querySelectorAll('tr')];
    if (trList.length < 2) continue;
    const firstCells = [...trList[0]!.querySelectorAll('th, td')].map((cell) => clean(cell.textContent, 120));
    const hasHeader = trList[0]!.querySelectorAll('th').length > 0 || trList[0]!.parentElement?.tagName.toUpperCase() === 'THEAD';
    const headers = hasHeader ? firstCells : firstCells.map((_, index) => `열 ${index + 1}`);
    const bodyRows = (hasHeader ? trList.slice(1) : trList)
      .map((row) => [...row.querySelectorAll('th, td')].map((cell) => clean(cell.textContent, 160)))
      .filter((cells) => cells.some(Boolean));
    if (bodyRows.length > 0) tables.push({ caption, headers, rows: bodyRows });
  }
  return tables;
}

function extractItems(doc: Document, baseUrl: string): StructuredItem[] {
  const seen = new Set<string>();
  const items: StructuredItem[] = [];
  const candidates = doc.querySelectorAll(
    '[role="listitem"], [data-result], .result, .search-result, .search_item, .lst_total > li, .news_wrap, main article, main li, section li, dl > dt',
  );
  for (const node of candidates) {
    if (node.closest('nav, header, footer, aside')) continue;
    if (node.tagName.toUpperCase() === 'DT') {
      const dd = node.nextElementSibling?.tagName.toUpperCase() === 'DD' ? node.nextElementSibling : null;
      const anchor = node.querySelector('a[href]');
      const title = clean(anchor?.textContent || node.textContent, 160);
      const url = resolveHref(anchor?.getAttribute('href') ?? null, baseUrl);
      const snippet = clean(dd?.textContent, 260);
      if (title.length >= 2 && !IGNORE_LINK.test(title) && !seen.has(`${title}|${url ?? ''}`)) {
        seen.add(`${title}|${url ?? ''}`);
        items.push({ title, url, snippet });
      }
      continue;
    }

    const heading = node.querySelector('h1, h2, h3, h4, .title, .api_txt_lines, a[href]');
    const anchor = heading?.tagName.toUpperCase() === 'A' ? heading : heading?.querySelector('a[href]') ?? node.querySelector('a[href]');
    const title = clean(heading?.textContent || anchor?.textContent, 160);
    if (title.length < 2 || IGNORE_LINK.test(title)) continue;
    const url = resolveHref(anchor?.getAttribute('href') ?? null, baseUrl);
    if (url && url === baseUrl) continue;
    const fullText = clean(node.textContent, 340);
    const snippet = clean(fullText.startsWith(title) ? fullText.slice(title.length) : fullText, 240);
    const metaNode = node.querySelector('time, .date, .meta, .source, cite, small');
    const meta = clean(metaNode?.textContent, 80) || undefined;
    const key = `${title}|${url ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ title, url, snippet, ...(meta && { meta }) });
  }
  return items;
}

function extractPagination(doc: Document, baseUrl: string): { label: string; url: string }[] {
  const seen = new Set<string>();
  const links: { label: string; url: string }[] = [];
  for (const anchor of doc.querySelectorAll('a[href]')) {
    const label = clean(anchor.textContent || anchor.getAttribute('aria-label'), 40);
    const rel = (anchor.getAttribute('rel') ?? '').toLowerCase();
    const url = resolveHref(anchor.getAttribute('href'), baseUrl);
    if (!url || seen.has(url)) continue;
    if (rel.includes('next') || rel.includes('prev') || PAGINATION_LABEL.test(label) || PAGINATION_QUERY.test(url)) {
      seen.add(url);
      links.push({ label: label || rel || '페이지', url });
    }
  }
  return links.slice(0, 12);
}

/**
 * 검색 포털·목록·표·대시보드처럼 단일 기사가 아닌 페이지에서 구조화 정보를 꺼낸다.
 */
export function extractStructured(html: string, url: string, frames: readonly FrameSnapshot[] = []): StructuredPage {
  const headings: { level: number; text: string }[] = [];
  const items: StructuredItem[] = [];
  const tables: StructuredTable[] = [];
  const pagination: { label: string; url: string }[] = [];
  const seenItems = new Set<string>();
  const seenPages = new Set<string>();

  const scan = (rawHtml: string, baseUrl: string) => {
    const { document } = parseHTML(whole(rawHtml));
    for (const h of document.querySelectorAll('h1, h2, h3, h4')) {
      if (h.closest('nav, header, footer, aside')) continue;
      const text = clean(h.textContent, 140);
      if (text) headings.push({ level: Number(h.tagName.slice(1)), text });
    }
    for (const item of extractItems(document, baseUrl)) {
      const key = `${item.title}|${item.url ?? ''}`;
      if (!seenItems.has(key)) {
        seenItems.add(key);
        items.push(item);
      }
    }
    tables.push(...extractTables(document));
    for (const pageLink of extractPagination(document, baseUrl)) {
      if (!seenPages.has(pageLink.url)) {
        seenPages.add(pageLink.url);
        pagination.push(pageLink);
      }
    }
  };

  scan(html, url);
  for (const frame of frames) {
    if (frame.html.trim()) scan(frame.html, frame.url);
  }

  const parsedUrl = URL.parse(url);
  const isSearchUrl = Boolean(parsedUrl && (SEARCH_PATH.test(parsedUrl.pathname) || parsedUrl.searchParams.has('q') || parsedUrl.searchParams.has('query')));
  const kind: StructuredPage['kind'] =
    isSearchUrl && items.length > 0 ? 'search' : items.length >= 3 || tables.length > 0 ? 'listing' : headings.length > 0 ? 'article' : 'app';

  return { kind, headings, items, tables, pagination };
}

/** 구조화 데이터를 Markdown 텍스트로 정리한다 (검색 결과·표·목록용) */
export function structuredToMarkdown(title: string, data: StructuredPage): string {
  const sections: string[] = [];
  if (title) sections.push(`# ${title}`);
  if (data.items.length > 0) {
    const lines = data.items.map((item) => {
      const head = item.url ? `[${item.title}](${item.url.replaceAll(')', '%29')})` : item.title;
      const meta = item.meta ? ` (${item.meta})` : '';
      const snippet = item.snippet ? ` — ${item.snippet}` : '';
      return `- ${head}${meta}${snippet}`;
    });
    sections.push(lines.join('\n'));
  }
  for (const table of data.tables) {
    const width = Math.max(table.headers.length, ...table.rows.map((row) => row.length));
    if (width === 0) continue;
    const rowLine = (cells: string[]) => `| ${Array.from({ length: width }, (_, index) => (cells[index] ?? '').replaceAll('|', '\\|')).join(' | ')} |`;
    const body = [rowLine(table.headers), rowLine(Array<string>(width).fill('---')), ...table.rows.map(rowLine)].join('\n');
    sections.push(table.caption ? `## ${table.caption}\n\n${body}` : body);
  }
  if (data.pagination.length > 0) {
    sections.push(`## 다른 쪽\n\n${data.pagination.map(({ label, url }) => `- [${label}](${url.replaceAll(')', '%29')})`).join('\n')}`);
  }
  return sections.join('\n\n').trim();
}
