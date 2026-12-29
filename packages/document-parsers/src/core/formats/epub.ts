import { ParseError, type ParsedDocument, type ParsedPart } from '../../contract/types';
import { Archive, resolvePath } from '../archive';
import { escapeText, joinBlocks, tableOf, wrap, type Block } from '../markdown';
import { elements, find, findAll, textOf, type XmlElement } from '../xml';

export function parseEpub(bytes: Uint8Array): ParsedDocument {
  const archive = new Archive(bytes);
  if (archive.xml('META-INF/encryption.xml') && !archive.xml('META-INF/container.xml')) throw new ParseError('locked', '복사 방지가 걸린 책입니다');
  const path = find(archive.need('META-INF/container.xml'), 'rootfile')?.attributes['full-path'] ?? '';
  const book = archive.need(path);
  const folder = path.slice(0, path.lastIndexOf('/') + 1);
  const files = new Map(findAll(book, 'item').map(({ attributes: { id = '', href = '' } }) => [id, resolvePath(folder, decodeURIComponent(href))]));
  const parts = findAll(book, 'itemref').flatMap(({ attributes }): ParsedPart[] => {
    const page = archive.xml(files.get(attributes['idref'] ?? '') ?? '');
    const markdown = joinBlocks(blocks(find(page, 'body')));
    return markdown ? [{ name: headingOf(page) ?? null, markdown }] : [];
  });
  return { title: textOf(find(book, 'title')).trim() || null, author: findAll(book, 'creator').map((each) => textOf(each).trim()).join(', ') || null, parts };
}

const HEADING = /^h([1-6])$/;
const headingOf = (page: XmlElement | undefined): string | undefined => ['h1', 'h2', 'h3'].map((name) => textOf(find(page, name)).replace(/\s+/g, ' ').trim()).find(Boolean);
const BLOCKS = /^(?:p|h[1-6]|ul|ol|table|blockquote|div|section|article|pre|hr|figure|header|footer|main|aside|nav|dl|dt|dd|figcaption)$/;

function blocks(parent: XmlElement | undefined, depth = 0): Block[] {
  const made: Block[] = [];
  let loose = '';
  const flush = () => {
    if (loose.trim()) made.push({ text: loose.trim() });
    loose = '';
  };
  for (const each of parent?.children ?? []) {
    if (typeof each === 'string' || !BLOCKS.test(each.name)) {
      loose += typeof each === 'string' ? escapeText(each.replace(/\s+/g, ' ')) : inline(each);
      continue;
    }
    flush();
    made.push(...block(each, depth));
  }
  flush();
  return made;
}
function block(element: XmlElement, depth: number): Block[] {
  const level = HEADING.exec(element.name)?.[1];
  if (level) return [{ text: `${'#'.repeat(Number(level))} ${content(element).replaceAll('**', '')}` }];
  if (element.name === 'ul' || element.name === 'ol') {
    return elements(element).filter(({ name }) => name === 'li').flatMap((item) => {
      const inside = blocks(item, depth + 1);
      const own = inside.filter((each) => !each.isItem).map(({ text }) => text).join(' ');
      return [{ text: `${'   '.repeat(depth)}${element.name === 'ol' ? '1.' : '-'} ${own}`, isItem: true }, ...inside.filter((each) => each.isItem)];
    });
  }
  if (element.name === 'table') return [{ text: tableOf(findAll(element, 'tr').map((row) => elements(row).filter(({ name }) => name === 'td' || name === 'th').map(content))) }];
  if (element.name === 'blockquote') return [{ text: joinBlocks(blocks(element)).split('\n').map((line) => `> ${line}`.trimEnd()).join('\n') }];
  if (element.name === 'pre') return [{ text: `\`\`\`\n${textOf(element).replace(/\n$/, '')}\n\`\`\`` }];
  if (element.name === 'hr') return [{ text: '---' }];
  return blocks(element, depth);
}
const content = (element: XmlElement): string => element.children.map((each) => (typeof each === 'string' ? escapeText(each.replace(/\s+/g, ' ')) : inline(each))).join('').trim();
function inline(element: XmlElement): string {
  if (element.name === 'br') return '\\\n';
  if (['script', 'style', 'img', 'svg'].includes(element.name)) return '';
  const text = element.children.map((each) => (typeof each === 'string' ? escapeText(each.replace(/\s+/g, ' ')) : inline(each))).join('');
  if (element.name === 'strong' || element.name === 'b') return wrap(text, '**');
  if (element.name === 'em' || element.name === 'i') return wrap(text, '*');
  const { href } = element.attributes;
  return element.name === 'a' && href && /^https?:/.test(href) ? `[${text}](${href})` : text;
}
