import { ParseError, type ParsedDocument } from '../../contract/types';
import { decodeText } from '../decode';
import { parseHtmlTree } from '../htmlTree';
import { addressOf, codeBlock, codeSpan, escapeText, joinBlocks, tableOf, wrap, type Block } from '../markdown';
import { elements, find, findAll, textOf, type XmlElement } from '../xml';

const HIDDEN = new Set(['head', 'title', 'meta', 'link', 'script', 'style', 'noscript', 'svg', 'template', 'iframe', 'select', 'textarea', 'button']);
const BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'dl', 'dt', 'dd', 'table', 'blockquote', 'pre', 'hr', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'nav', 'figure', 'figcaption', 'address', 'center', 'details', 'summary', 'fieldset', 'form', 'html', 'body']);

/** 웹 문서(HTML, XHTML) */
export function parseHtml(bytes: Uint8Array): ParsedDocument {
  const raw = decodeText(bytes).replace(/^\ufeff/, '');
  if (raw.includes('\0')) throw new ParseError('broken', '글로 된 HTML 파일이 아닙니다');
  const root = parseHtmlTree(raw);
  const author = findAll(root, 'meta').find(({ attributes }) => attributes['name']?.toLowerCase() === 'author')?.attributes['content'];
  return {
    title: textOf(find(root, 'title')).replace(/\s+/g, ' ').trim() || null,
    author: author?.trim() || null,
    parts: [{ name: null, markdown: joinBlocks(blocks(root)) }],
  };
}

function blocks(parent: XmlElement, depth = 0): Block[] {
  const made: Block[] = [];
  let loose = '';
  const flush = () => {
    const text = loose.trim();
    if (text) made.push({ text: text.replace(/ *\n */g, '\\\n') });
    loose = '';
  };
  for (const each of parent.children) {
    if (typeof each === 'string') loose += escapeText(each.replace(/\s+/g, ' '));
    else if (HIDDEN.has(each.name)) continue;
    else if (BLOCKS.has(each.name)) {
      flush();
      made.push(...block(each, depth));
    } else if (hasBlock(each)) {
      // `<a><div>…</div></a>`처럼 글자 태그가 문단을 감쌌다
      flush();
      made.push(...blocks(each, depth));
    } else loose += inline(each);
  }
  flush();
  return made;
}
const hasBlock = (element: XmlElement): boolean => elements(element).some((each) => BLOCKS.has(each.name) || hasBlock(each));

function block(element: XmlElement, depth: number): Block[] {
  const { name } = element;
  if (/^h[1-6]$/.test(name)) {
    const text = line(element).replaceAll('**', '');
    return text ? [{ text: `${'#'.repeat(Number(name[1]))} ${text}` }] : [];
  }
  if (name === 'ul' || name === 'ol') return elements(element).flatMap((each) => (each.name === 'li' ? item(each, name === 'ol' ? '1.' : '-', depth) : blocks({ ...element, name: '', children: [each] }, depth + 1)));
  if (name === 'table') {
    const rows = findAll(element, 'tr').map((row) => elements(row).filter((cell) => cell.name === 'td' || cell.name === 'th').map(cellText));
    const caption = find(element, 'caption');
    return [...(caption ? [{ text: line(caption) }] : []), { text: tableOf(rows) }];
  }
  if (name === 'blockquote') return [{ text: joinBlocks(blocks(element)).replace(/^.*$/gm, (each) => `> ${each}`.trimEnd()) }].filter(({ text }) => text !== '>');
  if (name === 'pre') {
    const code = preText(element).replace(/^\n|\n$/g, '');
    const language = /\blang(?:uage)?-([\w+#-]+)/.exec(`${element.attributes['class'] ?? ''} ${find(element, 'code')?.attributes['class'] ?? ''}`)?.[1];
    return code.trim() ? [{ text: codeBlock(code, language) }] : [];
  }
  return name === 'hr' ? [{ text: '---' }] : blocks(element, depth);
}

/** 여러 줄인 것(코드, 표)은 항목의 글 아래에 들여 적는다 */
function item(element: XmlElement, mark: string, depth: number): Block[] {
  const inside = blocks(element, depth + 1);
  const own = inside.filter(({ isItem }) => !isItem).map(({ text }) => text.replaceAll('\\\n', ' '));
  const short = own.filter((text) => !text.includes('\n')).join(' ');
  const long = own.filter((text) => text.includes('\n')).map((text) => `\n\n${text.replace(/^(?=.)/gm, '   '.repeat(depth + 1))}`);
  return [...(own.length > 0 ? [{ text: `${'   '.repeat(depth)}${mark} ${short}${long.join('')}`, isItem: true }] : []), ...inside.filter(({ isItem }) => isItem)];
}

const cellText = (cell: XmlElement): string => (hasBlock(cell) ? blocks(cell).map(({ text }) => text.replaceAll('\\\n', '\n')).join('\n') : contents(cell).trim());
const line = (element: XmlElement): string => contents(element).replace(/\s+/g, ' ').trim();
const preText = (element: XmlElement): string => element.children.map((each) => (typeof each === 'string' ? each : each.name === 'br' ? '\n' : preText(each))).join('');
const contents = (element: XmlElement): string => element.children.map((each) => (typeof each === 'string' ? escapeText(each.replace(/\s+/g, ' ')) : inline(each))).join('');

/** 줄바꿈은 `\n`으로 둔다. 문단에서는 `\`를 붙이고 표의 칸에서는 `<br>`이 된다 */
function inline(element: XmlElement): string {
  const { name, attributes } = element;
  if (HIDDEN.has(name)) return '';
  if (name === 'br') return '\n';
  if (name === 'img') return attributes['src'] ? `![${escapeText(attributes['alt'] ?? '')}](${addressOf(attributes['src'])})` : '';
  if (name === 'code') return codeSpan(textOf(element));
  const inner = contents(element);
  if (name === 'a') return attributes['href'] && inner.trim() && !/^\s*(?:javascript|vbscript|data):/i.test(attributes['href']) ? `[${inner.trim()}](${addressOf(attributes['href'])})` : inner;
  if (name === 'strong' || name === 'b') return wrap(inner, '**');
  if (name === 'em' || name === 'i') return wrap(inner, '*');
  if (name === 'del' || name === 's') return wrap(inner, '~~');
  return inner;
}
