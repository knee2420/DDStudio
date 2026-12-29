import type { ParsedDocument, ParseOptions } from '../../contract/types';
import { Archive } from '../archive';
import { addressOf, escapeText, joinBlocks, tableOf, type Block } from '../markdown';
import { elements, find, findAll, textOf, type XmlElement } from '../xml';

/** OpenDocument Text(.odt). 제목, 문단, 목록, 표, 링크, 그림을 읽는다 */
export function parseOdt(bytes: Uint8Array, { imageAt }: ParseOptions = {}): ParsedDocument {
  const archive = new Archive(bytes);
  const content = archive.need('content.xml');
  const body = find(find(content, 'body'), 'text') ?? find(content, 'text');
  const meta = archive.xml('meta.xml');
  // 그림은 글로 바꿔 둔다. 문단 안에 있든 밖에 있든 그 자리에 남는다
  for (const image of findAll(body, 'image')) image.attributes['placed'] = imageAt?.(image.attributes['href'] ?? '') ?? '';
  const title = textOf(find(meta, 'title')).trim() || null;
  const author = textOf(find(meta, 'initial-creator') ?? find(meta, 'creator')).trim() || null;
  return { title, author, parts: [{ name: null, markdown: joinBlocks(blocks(body)) }] };
}

function blocks(parent: XmlElement | undefined, depth = 0): Block[] {
  return elements(parent).flatMap((el): Block[] => {
    if (el.name === 'h') {
      const level = Math.min(6, Math.max(1, Number(el.attributes['outline-level'] ?? 1) || 1));
      const text = inlineText(el).replace(/\s+/g, ' ').trim();
      return text ? [{ text: `${'#'.repeat(level)} ${text}` }] : [];
    }
    if (el.name === 'p') {
      const text = inlineText(el).trim();
      return text ? [{ text: text.replace(/ *\n */g, '\\\n') }] : [];
    }
    if (el.name === 'image') return [{ text: el.attributes['placed'] ?? '' }];
    if (el.name === 'list') {
      return elements(el).filter(({ name }) => name === 'list-item').flatMap((item) => {
        const inner = blocks(item, depth + 1);
        const own = inner.filter((b) => !b.isItem).map((b) => b.text.replaceAll('\\\n', ' ')).join(' ');
        const prefix = `${'   '.repeat(depth)}- `;
        return [...(own ? [{ text: `${prefix}${own}`, isItem: true }] : []), ...inner.filter((b) => b.isItem)];
      });
    }
    if (el.name === 'table') {
      const rows = findAll(el, 'table-row').map((row) =>
        elements(row).filter(({ name }) => name === 'table-cell').map((cell) => blocks(cell).map((b) => b.text.replaceAll('\\\n', '\n')).filter(Boolean).join('\n')),
      );
      return rows.length > 0 ? [{ text: tableOf(rows) }] : [];
    }
    return ['section', 'frame', 'text-box'].includes(el.name) ? blocks(el, depth) : [];
  });
}

function inlineText(element: XmlElement): string {
  return element.children
    .map((child) => {
      if (typeof child === 'string') return escapeText(child.replace(/\s+/g, ' '));
      if (child.name === 'image') return child.attributes['placed'] ?? '';
      if (child.name === 's') return ' '.repeat(Number(child.attributes['c'] ?? 1) || 1);
      if (child.name === 'tab') return ' ';
      if (child.name === 'line-break') return '\n';
      if (child.name === 'a') {
        const href = child.attributes['href'] ?? '';
        const label = inlineText(child).trim();
        return href && label ? `[${label}](${addressOf(href)})` : label;
      }
      return inlineText(child);
    })
    .join('');
}
