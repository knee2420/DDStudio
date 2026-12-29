import type { ParsedDocument, ParseOptions } from '../../contract/types';
import { Archive } from '../archive';
import { picturesIn } from '../pictures';
import { escapeText, joinBlocks, tableOf, wrap, type Block } from '../markdown';
import { child, elements, find, findAll, type XmlElement } from '../xml';

const isOn = (element: XmlElement | undefined) => element !== undefined && !['0', 'false', 'none'].includes(element.attributes['val'] ?? '');

export function parseDocx(bytes: Uint8Array, { imageAt }: ParseOptions = {}): ParsedDocument {
  const archive = new Archive(bytes);
  const body = find(archive.need('word/document.xml'), 'body');
  const links = archive.links('word/document.xml');
  const levels = headingLevels(archive.xml('word/styles.xml'));
  const isOrdered = numberings(archive.xml('word/numbering.xml'));

  const inline = (parent: XmlElement): string =>
    elements(parent)
      .map((element): string => {
        if (element.name === 'r') return run(element);
        if (element.name === 'hyperlink') {
          const href = links.get(element.attributes['id'] ?? '');
          const text = inline(element);
          return href && text.trim() ? `[${text}](${href.replace(/[\s()]/g, encodeURIComponent)})` : text;
        }
        // 지운 글은 읽지 않는다
        return ['del', 'moveFrom', 'pPr'].includes(element.name) ? '' : ['ins', 'moveTo', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(element.name) ? inline(element) : '';
      })
      .join('');
  const pictures = (element: XmlElement) => (imageAt ? picturesIn(element).map(({ link, alt }) => (links.has(link) ? imageAt(links.get(link)!, alt) : '')).join('') : '');
  const run = (element: XmlElement): string => {
    const text = elements(element).map(({ name, children }) => (name === 't' ? escapeText(children.join('')) : name === 'tab' ? ' ' : name === 'br' || name === 'cr' ? '\n' : name === 'noBreakHyphen' ? '-' : '')).join('');
    const style = child(element, 'rPr');
    if (isOn(child(style, 'vanish'))) return '';
    return [['strike', '~~'], ['i', '*'], ['b', '**']].reduce((made, [name, mark]) => (isOn(child(style, name!)) ? wrap(made, mark!) : made), text) + pictures(element);
  };
  const paragraph = (element: XmlElement): Block => {
    const properties = child(element, 'pPr');
    const style = child(properties, 'pStyle')?.attributes['val'] ?? '';
    const outline = child(properties, 'outlineLvl')?.attributes['val'];
    const level = outline !== undefined && Number(outline) < 6 ? Number(outline) + 1 : levels.get(style);
    const text = inline(element).trim();
    if (!text) return { text: '' };
    if (level) return { text: `${'#'.repeat(level)} ${text.replace(/\n/g, ' ').replaceAll('**', '')}` };
    const list = child(properties, 'numPr');
    const id = child(list, 'numId')?.attributes['val'];
    if (list && id !== '0') {
      const depth = Number(child(list, 'ilvl')?.attributes['val'] ?? 0);
      return { text: `${'   '.repeat(depth)}${isOrdered(id ?? '', depth) ? '1.' : '-'} ${text.replace(/\n/g, ' ')}`, isItem: true };
    }
    return { text: text.replace(/\n/g, '\\\n') };
  };
  const table = (element: XmlElement): Block => ({
    text: tableOf(
      elements(element).filter(({ name }) => name === 'tr').map((row) =>
        elements(row).filter(({ name }) => name === 'tc').flatMap((cell) => {
          const span = Number(find(child(cell, 'tcPr'), 'gridSpan')?.attributes['val'] ?? 1);
          return [findAll(cell, 'p').map((each) => inline(each).trim()).filter(Boolean).join('\n'), ...Array<string>(Math.max(0, span - 1)).fill('')];
        }),
      ),
    ),
  });
  const blocks = (parent: XmlElement | undefined): Block[] => elements(parent).flatMap((element) => (element.name === 'p' ? [paragraph(element)] : element.name === 'tbl' ? [table(element)] : ['sdt', 'sdtContent', 'ins', 'customXml'].includes(element.name) ? blocks(element) : []));

  return { ...archive.properties(), parts: [{ name: null, markdown: joinBlocks(blocks(body)) }] };
}

/** 모양의 이름이 「heading 1」이거나, 그것을 이어받은 모양. 한글 워드도 안쪽 이름은 영어다 */
function headingLevels(styles: XmlElement | undefined): Map<string, number> {
  const all = new Map(findAll(styles, 'style').map((style) => [style.attributes['styleId'] ?? '', style]));
  const levelOf = (id: string, seen = 0): number | undefined => {
    const style = all.get(id);
    if (!style || seen > 10) return undefined;
    const name = child(style, 'name')?.attributes['val'] ?? '';
    const level = Number(/^heading (\d)$/i.exec(name)?.[1] ?? (/^title$/i.test(name) ? 1 : NaN));
    if (level) return Math.min(6, level);
    const parent = child(style, 'basedOn')?.attributes['val'];
    return parent === undefined ? undefined : levelOf(parent, seen + 1);
  };
  return new Map([...all.keys()].flatMap((id) => { const level = levelOf(id); return level ? [[id, level] as const] : []; }));
}

function numberings(numbering: XmlElement | undefined): (id: string, depth: number) => boolean {
  const kinds = new Map(findAll(numbering, 'abstractNum').map((each) => [each.attributes['abstractNumId'] ?? '', each]));
  const uses = new Map(findAll(numbering, 'num').map((each) => [each.attributes['numId'] ?? '', child(each, 'abstractNumId')?.attributes['val']]));
  return (id, depth) => {
    const level = elements(kinds.get(uses.get(id) ?? '')).find((each) => each.name === 'lvl' && Number(each.attributes['ilvl']) === depth);
    const format = child(level, 'numFmt')?.attributes['val'];
    return format !== undefined && format !== 'bullet' && format !== 'none';
  };
}
