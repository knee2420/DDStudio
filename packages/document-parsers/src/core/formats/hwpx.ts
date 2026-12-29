import type { ParsedDocument, ParseOptions } from '../../contract/types';
import { Archive } from '../archive';
import { escapeText, joinBlocks, tableOf, type Block } from '../markdown';
import { elements, find, findAll, textOf, type XmlElement } from '../xml';

/** 한글 2014부터의 새 형식. 글과 표, 그림을 읽는다 */
export function parseHwpx(bytes: Uint8Array, { imageAt }: ParseOptions = {}): ParsedDocument {
  const archive = new Archive(bytes);
  const sections = archive.names.filter((name) => /^Contents\/section\d+\.xml$/.test(name)).sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]));
  if (sections.length === 0) archive.need('Contents/section0.xml');
  const package_ = archive.xml('Contents/content.hpf');
  const creator = findAll(package_, 'meta').find(({ attributes }) => attributes['name'] === 'creator');
  const files = new Map(findAll(package_, 'item').map(({ attributes: { id = '', href = '' } }) => [id, href]));
  const picture: Picture = (element) => {
    const path = files.get(find(element, 'img')?.attributes['binaryItemIDRef'] ?? '');
    return path && imageAt ? imageAt(path) : '';
  };
  return {
    title: textOf(find(package_, 'title')).trim() || null,
    author: textOf(creator).trim() || null,
    parts: sections.map((name) => ({ name: null, markdown: joinBlocks(blocks(find(archive.xml(name), 'sec'), picture)) })),
  };
}

type Picture = (element: XmlElement) => string;
const blocks = (parent: XmlElement | undefined, picture: Picture): Block[] =>
  elements(parent).filter(({ name }) => name === 'p').flatMap((paragraph) => {
    const runs = elements(paragraph).filter(({ name }) => name === 'run');
    const text = runs.flatMap((run) => elements(run).filter(({ name }) => name === 't').map(textOf)).join('').trim();
    const inside = runs.flatMap(elements);
    return [{ text: escapeText(text) }, ...inside.flatMap((table): Block[] => (table.name === 'pic' ? [{ text: picture(table) }] : table.name !== 'tbl' ? [] : [{ text: tableOf(elements(table).filter(({ name }) => name === 'tr').map((row) => elements(row).filter(({ name }) => name === 'tc').map((cell) => blocks(find(cell, 'subList'), picture).map((each) => each.text).filter(Boolean).join('\n')))) }]))];
  });
