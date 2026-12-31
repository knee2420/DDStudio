import type { ReadDocumentBlocks } from '../../contract/document';
import type { FormatHandler } from '../../contract/format';
import { extension } from '../../lib/paths';
import { reviewText } from './compare';
import type { TextBody, TextRow } from './types';

export { propertyPanes, textPanes, type PaneLayout, type PaneRow, type PaneTone, type PropertyPaneRow, type TextPane } from './panes';
export type { PropertyRow, TextBlock, TextBody, TextRow } from './types';

function oneSided(body: TextBody, added: boolean): TextBody {
  const rows = body.rows.map((row): TextRow => ({ ...row, ...(added ? { before: null } : { after: null }) }));
  const properties = body.properties.map(({ key, change, after }) => ({ key, change, ...(added ? { after } : { before: after }) }));
  return { ...body, rows, properties, ...(added ? { before: '' } : { after: '' }) };
}

function linksIn(markdown: string): string[] {
  const text = markdown.replace(/^(`{3,}|~{3,})[\s\S]*?^\1\s*$/gm, '').replace(/`[^`\n]*`/g, '');
  const wiki = Array.from(text.matchAll(/\[\[([^\]|#\n]+)[^\]\n]*\]\]/g), (match) => `[[${match[1]!.trim()}]]`);
  const inline = Array.from(text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g), (match) => match[1]!).filter((href) => !/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href));
  return [...new Set([...wiki, ...inline])];
}

const textFormatOf = (readBlocks: ReadDocumentBlocks | null): Pick<FormatHandler<TextBody>, 'compare' | 'oneSided'> => ({
  compare({ before, after, ignoreWhitespace }, tools) {
    return typeof before === 'string' && typeof after === 'string' ? reviewText(before, after, { readBlocks, ignoreWhitespace }, tools) : null;
  },
  oneSided,
});

/** Markdown. 편집기가 나눈 블록마다 정한다 */
export const documentFormat = (readBlocks: ReadDocumentBlocks): FormatHandler<TextBody> => ({ id: 'document', accepts: (path) => ['md', 'markdown'].includes(extension(path)), links: linksIn, ...textFormatOf(readBlocks) });
/** 코드와 그 밖의 모든 글. 이어진 줄마다 정한다 */
export const textFormat: FormatHandler<TextBody> = { id: 'text', accepts: () => true, ...textFormatOf(null) };
