import type { ParsedDocument, ParsedPart, ParseOptions } from '../../contract/types';
import { Archive } from '../archive';
import { escapeText, joinBlocks, tableOf, wrap, type Block } from '../markdown';
import { picturesIn } from '../pictures';
import { child, elements, find, findAll, textOf, type XmlElement } from '../xml';

export function parsePptx(bytes: Uint8Array, { imageAt }: ParseOptions = {}): ParsedDocument {
  const archive = new Archive(bytes);
  const deck = archive.need('ppt/presentation.xml');
  const links = archive.links('ppt/presentation.xml');
  const parts = findAll(deck, 'sldId').flatMap(({ attributes }): ParsedPart[] => {
    // id가 둘이다. r:id가 뒤에 오므로 그것이 남는다
    const path = links.get(attributes['id'] ?? '');
    const slide = path && archive.xml(path);
    if (!slide || find(slide, 'sld')?.attributes['show'] === '0') return [];
    const files = archive.links(path);
    let name: string | null = null;
    const blocks = shapes(find(slide, 'spTree')).flatMap((shape): Block[] => {
      if (shape.name === 'graphicFrame') return findAll(shape, 'tbl').map((table) => ({ text: tableOf(findAll(table, 'tr').map((row) => findAll(row, 'tc').map((cell) => paragraphs(cell).map(({ text }) => text).join('\n')))) }));
      if (shape.name === 'pic') return imageAt ? picturesIn(shape).flatMap(({ link, alt }) => (files.has(link) ? [{ text: imageAt(files.get(link)!, alt) }] : [])) : [];
      const kind = find(shape, 'ph')?.attributes['type'];
      if (kind === 'sldNum' || kind === 'dt' || kind === 'ftr') return [];
      const lines = paragraphs(child(shape, 'txBody'));
      if (kind === 'title' || kind === 'ctrTitle') {
        const title = lines.map(({ text }) => text).join(' ').trim();
        name ??= title || null;
        return [{ text: title && `# ${title}` }];
      }
      return lines.length === 1 ? [{ text: lines[0]!.text }] : lines.map(({ text, depth }) => ({ text: `${'  '.repeat(depth)}- ${text}`, isItem: true }));
    });
    const notesPath = [...files.values()].find((target) => /notesSlide\d+\.xml$/.test(target));
    const notes = findAll(notesPath ? archive.xml(notesPath) : undefined, 'sp').filter((shape) => find(shape, 'ph')?.attributes['type'] === 'body').flatMap((shape) => paragraphs(child(shape, 'txBody')).map(({ text }) => text));
    if (notes.length > 0) blocks.push({ text: ['**발표자 메모**', ...notes].map((line) => `> ${line}`).join('\n>\n') });
    return [{ name, markdown: joinBlocks(blocks) }];
  });
  return { ...archive.properties(), parts };
}

/** 묶은 도형은 풀어서 본다 */
const shapes = (tree: XmlElement | undefined): XmlElement[] => elements(tree).flatMap((each) => (each.name === 'grpSp' ? shapes(each) : each.name === 'sp' || each.name === 'graphicFrame' || each.name === 'pic' ? [each] : []));

const paragraphs = (body: XmlElement | undefined): { text: string; depth: number }[] =>
  findAll(body, 'p').flatMap((paragraph) => {
    const text = elements(paragraph)
      .map((run) => (run.name === 'br' ? ' ' : run.name === 'r' || run.name === 'fld' ? (child(run, 'rPr')?.attributes['b'] === '1' ? wrap(escapeText(textOf(child(run, 't'))), '**') : escapeText(textOf(child(run, 't')))) : ''))
      .join('')
      .trim();
    return text ? [{ text, depth: Number(child(paragraph, 'pPr')?.attributes['lvl'] ?? 0) }] : [];
  });
