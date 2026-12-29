import type { ConvertDocumentOptions, ConvertedDocument, ConvertedImage } from '../contract/types';
import { ParseError } from '../contract/types';
import { readImages } from '../core/archive';
import { addressOf, escapeText } from '../core/markdown';
import { parseWith } from '../core/parseDocument';
import { parserRegistry } from '../core/registry';

/** 그림이 들어갈 자리. 저장한 뒤에 `placeImages`가 진짜 주소로 바꾼다 */
const PLACE = 'dd-image:';

/** 문서를 Markdown 한 벌로 바꾼다. 그림은 있던 자리에 번호로 두고 따로 돌려준다. 파일에는 손대지 않는다 */
export function convertDocument(bytes: Uint8Array, { name, format }: ConvertDocumentOptions): ConvertedDocument {
  const spec = format === undefined ? parserRegistry.forName(name) : parserRegistry.get(format);
  if (!spec?.capabilities.includes('convert')) throw new ParseError('unsupported', `변환할 수 없는 형식입니다: ${format ?? name}`);

  const ids = new Map<string, number>();
  const imageAt = (path: string, alt = '') => {
    if (!ids.has(path)) ids.set(path, ids.size);
    return `![${escapeText(alt.replace(/\s+/g, ' ').trim())}](${PLACE}${ids.get(path)})`;
  };
  const parsed = parseWith(spec, bytes, { name, ...(spec.capabilities.includes('assets') && { imageAt }) });

  const body = parsed.parts
    .map(({ name: part, markdown }) => (part !== null && !/^#{1,6}\s/.test(markdown) ? `# ${part}\n\n${markdown}` : markdown))
    .filter((text) => text.trim() !== '')
    .join('\n\n');
  const title = parsed.title ?? name.replace(/\.[^./\\]+$/, '');
  const images: ConvertedImage[] = ids.size === 0 ? [] : readImages(bytes, (path) => ids.has(path)).map(({ path, ...image }) => ({ id: ids.get(path)!, ...image }));
  return { format: spec.id, title: parsed.title, author: parsed.author, markdown: `${[...(/^#{1,6}\s/.test(body) ? [] : [`# ${escapeText(title)}`]), body].filter(Boolean).join('\n\n')}\n`, images };
}

/** 저장한 그림의 주소를 적는다. 화면에 보일 수 없는 그림(EMF 등)의 자리는 비운다 */
export const placeImages = (markdown: string, addresses: ReadonlyMap<number, string>): string =>
  markdown
    .replace(new RegExp(`(!\\[(?:\\\\.|[^\\]\\\\])*\\]\\()${PLACE}(\\d+)\\)`, 'g'), (_, head: string, id: string) => (addresses.has(Number(id)) ? `${head}${addressOf(addresses.get(Number(id))!)})` : ''))
    .replace(/\n{3,}/g, '\n\n');
