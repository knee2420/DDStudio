import { Readability } from '@mozilla/readability';
import Defuddle from 'defuddle';
import { parseHTML } from 'linkedom';
import TurndownService from 'turndown';
import { cleanUrl } from '../core/address';
import { CrawlError } from '../core/errors';
import type { Extracted, FrameSnapshot, Notice, PageSource } from '../core/types';
import { buildPageSnapshot } from './snapshot';
import { extractStructured, structuredToMarkdown } from './structured';

const FILES: Readonly<Record<string, string>> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
/** 본문이 이보다 짧으면 못 찾은 것으로 본다 */
const ENOUGH = 80;
const CHALLENGE = /cf-challenge|challenge-platform|g-recaptcha|h-captcha|px-captcha|captcha-delivery/i;
const DROP = 'script, style, noscript, template, iframe, object, embed, form, input, button, select, textarea, link, meta, base, svg';

interface ArticleExtract {
  title: string | null;
  author: string | null;
  published: string | null;
  description: string | null;
  site: string | null;
  html: string;
  markdown: string;
}

function parseArticleHtml(rawHtml: string, url: string): ArticleExtract {
  const full = whole(rawHtml);
  let title: string | null = null;
  let author: string | null = null;
  let published: string | null = null;
  let description: string | null = null;
  let site: string | null = null;
  let contentHtml = '';

  // 1차: Defuddle (최신 웹 레이아웃·코드블록·수식·각주·schema.org 메타데이터 대응)
  try {
    const { document } = parseHTML(full);
    const parsed = new Defuddle(document as unknown as Document, { url, useAsync: false }).parse();
    title = parsed.title?.trim() || null;
    author = parsed.author?.trim() || null;
    published = parsed.published?.trim() || null;
    description = parsed.description?.trim() || null;
    site = parsed.site?.trim() || null;
    contentHtml = parsed.content?.trim() ?? '';
  } catch {
    contentHtml = '';
  }

  let body = contentHtml ? parseHTML(`<!doctype html><html><body>${contentHtml}</body></html>`).document.body : null;
  if (body) tidy(body, url);
  let markdown = body ? toMarkdown(body) : '';

  // 2차 폴백: Defuddle 결과가 짧으면 Readability로 보완
  if (markdown.length < ENOUGH) {
    try {
      const { document } = parseHTML(full);
      const article = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
      const readBody = article?.content ? parseHTML(`<!doctype html><html><body>${article.content}</body></html>`).document.body : null;
      if (readBody) tidy(readBody, url);
      const readMd = readBody ? toMarkdown(readBody) : '';
      if (readMd.length > markdown.length) {
        body = readBody;
        markdown = readMd;
        title = title || article?.title?.trim() || null;
        author = author || article?.byline?.trim() || null;
      }
    } catch {
      // 폴백 실패 시 1차 결과 유지
    }
  }

  return { title, author, published, description, site, html: body?.innerHTML ?? '', markdown };
}

/**
 * 받은 페이지에서 본문·메타·구조화 정보·접근성 스냅샷을 꺼낸다.
 * Defuddle 우선 + Readability 폴백을 쓰고, 중첩 iframe(네이버 블로그 등)과 포털 검색 목록까지 지원한다.
 */
export function extractPage({ url, mime, charset, bytes, frames = [], mode = 'auto' }: PageSource): Extracted {
  const name = nameOf(url);
  const base = { url, title: name, author: null, published: null, links: [], notices: [], thin: false };
  const plain = (page: Extracted['page']): Extracted => ({ page, asksPassword: false, subscribersOnly: false, challenge: false });
  const extension = FILES[mime];
  if (extension) return plain({ ...base, content: { kind: 'file', name: name.toLowerCase().endsWith(`.${extension}`) ? name : `${name}.${extension}`, mime, bytes } });
  const isHtml = mime === 'text/html' || mime === 'application/xhtml+xml';
  if (!isHtml && !/^text\/|^application\/(json|xml|.+\+(json|xml))$/.test(mime)) throw new CrawlError('unsupported', `읽을 수 없는 종류입니다: ${mime}`);
  const text = decode(bytes, charset);
  if (!isHtml) return plain({ ...base, content: { kind: 'text', markdown: text, html: `<pre>${escapeHtml(text)}</pre>` }, thin: text.trim().length === 0 });

  const { document } = parseHTML(whole(text));
  const meta = (...names: string[]) => names.map((key) => document.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content')?.trim()).find(Boolean) ?? null;
  const robots = meta('robots')?.toLowerCase() ?? '';
  const notices: Notice[] = [];
  if (/\bno(image)?ai\b/.test(robots) || meta('tdm-reservation') === '1') notices.push('no_ai');
  if (/\bnoarchive\b/.test(robots)) notices.push('no_archive');
  const linkSet = new Set(/\bnofollow\b/.test(robots) ? [] : linksIn(document, url));
  const published = meta('article:published_time', 'date', 'pubdate', 'dc.date') ?? document.querySelector('time[datetime]')?.getAttribute('datetime') ?? null;
  const heading = meta('og:title') ?? (document.querySelector('title')?.textContent?.trim() || name);
  const author = meta('author');
  const description = meta('og:description', 'description');
  const site = meta('og:site_name');
  const asksPassword = document.querySelector('input[type="password"]') !== null;
  const subscribersOnly = [...document.querySelectorAll('script[type="application/ld+json"]')].some((node) => /"isAccessibleForFree"\s*:\s*"?false/i.test(node.textContent ?? ''));

  // 주 문서 + 중첩 iframe 가운데 가장 본문이 풍부한 쪽을 채택한다
  let best = parseArticleHtml(text, url);
  const frameTexts: FrameSnapshot[] = frames.filter((frame) => frame.html.trim() !== '');
  for (const frame of frameTexts) {
    const frameDoc = parseHTML(whole(frame.html)).document;
    for (const foundLink of linksIn(frameDoc, frame.url)) linkSet.add(foundLink);
    const candidate = parseArticleHtml(frame.html, frame.url);
    if (candidate.markdown.length > best.markdown.length) {
      best = {
        ...candidate,
        title: candidate.title || best.title,
        author: candidate.author || best.author,
        published: candidate.published || best.published,
        description: candidate.description || best.description,
        site: candidate.site || best.site,
      };
    }
  }

  let markdown = best.markdown;
  let html = best.html;
  const resolvedTitle = best.title || heading;
  const structured = mode === 'structured' || mode === 'auto' ? extractStructured(text, url, frameTexts) : undefined;

  // 포털 검색 결과·목록·표 페이지: 기사 본문이 부족하거나 structured 모드면 구조화 결과를 Markdown으로 합성한다
  const hasRichStructure = Boolean(structured && (structured.items.length >= 2 || structured.tables.length >= 1));
  if (mode === 'structured' && structured) {
    const rendered = structuredToMarkdown(resolvedTitle, structured);
    if (rendered) {
      markdown = rendered;
      html = `<article><h1>${escapeHtml(resolvedTitle)}</h1><pre>${escapeHtml(rendered)}</pre></article>`;
    }
  } else if (mode === 'auto' && markdown.length < ENOUGH && hasRichStructure && structured && !asksPassword && !subscribersOnly) {
    const rendered = structuredToMarkdown(resolvedTitle, structured);
    if (rendered.length >= ENOUGH) {
      markdown = rendered;
      html = `<article><h1>${escapeHtml(resolvedTitle)}</h1><pre>${escapeHtml(rendered)}</pre></article>`;
    }
  }

  const snapshot = mode === 'snapshot' ? buildPageSnapshot(text, url, { frames: frameTexts }) : undefined;
  if (mode === 'snapshot' && snapshot && markdown.length < ENOUGH && snapshot.outline.length > 0) {
    markdown = snapshot.outline;
    html = `<pre>${escapeHtml(snapshot.outline)}</pre>`;
  }

  const thin = markdown.length < ENOUGH;
  return {
    page: {
      url,
      title: resolvedTitle,
      author: best.author || author,
      published: best.published || published,
      description: best.description || description,
      site: best.site || site,
      content: { kind: 'text', markdown, html },
      links: [...linkSet],
      notices,
      thin,
      ...(structured && (structured.items.length > 0 || structured.tables.length > 0) && { structured }),
      ...(snapshot && { snapshot }),
      ...(frameTexts.length > 0 && { frameCount: frameTexts.length }),
    },
    asksPassword,
    subscribersOnly,
    challenge: thin && CHALLENGE.test(text),
  };
}

function linksIn(document: Document, url: string): string[] {
  const from = URL.parse(document.querySelector('base')?.getAttribute('href') ?? '', url)?.href ?? url;
  const found = new Set<string>();
  for (const anchor of document.querySelectorAll('a[href]')) {
    if (/\bnofollow\b/.test(anchor.getAttribute('rel') ?? '')) continue;
    try {
      found.add(cleanUrl(anchor.getAttribute('href')!, from));
    } catch {
      // mailto:나 javascript:는 길이 아니다
    }
  }
  return [...found];
}

/** 돌 수 있는 것과 숨은 것을 걷어 내고 주소를 온전하게 바꾼다 */
function tidy(body: HTMLElement, base: string): void {
  for (const node of body.querySelectorAll(DROP)) node.remove();
  for (const node of body.querySelectorAll('*')) {
    for (const { name, value } of [...node.attributes]) {
      const target = (name === 'href' && node.localName === 'a') || (name === 'src' && node.localName === 'img') ? URL.parse(value, base) : null;
      if (target && /^https?:$/.test(target.protocol)) node.setAttribute(name, target.href);
      else if (!['alt', 'colspan', 'rowspan', 'lang', 'dir', 'datetime'].includes(name)) node.removeAttribute(name);
    }
  }
}

function toMarkdown(body: HTMLElement): string {
  const service = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  service.addRule('image', { filter: 'img', replacement: (_, node) => (node.getAttribute('alt')?.trim() ? `(그림: ${node.getAttribute('alt')!.trim()})` : '') });
  service.addRule('link', {
    filter: (node) => node.nodeName === 'A',
    replacement: (content, node) => {
      const href = node.getAttribute('href');
      return content.trim() && href ? `[${content.trim()}](${href.replaceAll(')', '%29')})` : content;
    },
  });
  service.addRule('table', {
    filter: 'table',
    replacement: (_, node) => {
      const rows = [...node.querySelectorAll('tr')].map((row) => [...row.querySelectorAll('th,td')].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').replaceAll('|', '\\|').trim()));
      const width = Math.max(0, ...rows.map((row) => row.length));
      if (width === 0) return '';
      const line = (cells: string[]) => `| ${Array.from({ length: width }, (__, index) => cells[index] ?? '').join(' | ')} |`;
      return `\n\n${[line(rows[0]!), line(Array<string>(width).fill('---')), ...rows.slice(1).map(line)].join('\n')}\n\n`;
    },
  });
  return service.turndown(body).replace(/\n{3,}/g, '\n\n').trim();
}

/** html이나 body 태그를 빼고 적은 페이지도 많다. 브라우저처럼 채워 넣는다 */
const whole = (text: string) => (/<body[\s>]/i.test(text) ? text : `<!doctype html><html><head></head><body>${text.replace(/<!doctype[^>]*>|<\/?(html|head)(\s[^>]*)?>/gi, '')}</body></html>`);

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

export function decode(bytes: Uint8Array, charset: string | null): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const label = charset ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
function nameOf(address: string): string {
  const { hostname, pathname } = new URL(address);
  const last = pathname.split('/').filter(Boolean).at(-1);
  if (!last) return hostname;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
