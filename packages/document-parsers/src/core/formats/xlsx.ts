import type { ParsedDocument, ParsedPart } from '../../contract/types';
import { Archive } from '../archive';
import { escapeText, tableOf, trimRows } from '../markdown';
import { child, elements, find, findAll, textOf, type XmlElement } from '../xml';

/** 엑셀이 처음부터 가진 날짜 모양의 번호 */
const DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 57, 58]);

export function parseXlsx(bytes: Uint8Array): ParsedDocument {
  const archive = new Archive(bytes);
  const workbook = archive.need('xl/workbook.xml');
  const links = archive.links('xl/workbook.xml');
  const shared = findAll(archive.xml('xl/sharedStrings.xml'), 'si').map((item) => findAll(item, 't').map(textOf).join(''));
  const isDate = dateStyles(archive.xml('xl/styles.xml'));
  const from1904 = ['1', 'true'].includes(find(workbook, 'workbookPr')?.attributes['date1904'] ?? '');

  const valueOf = (cell: XmlElement): string => {
    const { t: type, s: style } = cell.attributes;
    const value = textOf(child(cell, 'v'));
    if (type === 's') return shared[Number(value)] ?? '';
    if (type === 'inlineStr') return findAll(cell, 't').map(textOf).join('');
    if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE';
    if (value !== '' && type !== 'str' && type !== 'e' && isDate(Number(style ?? -1))) return dateText(Number(value) + (from1904 ? 1462 : 0));
    // 0.30000000000000004처럼 셈의 찌꺼기가 붙은 수
    return type === undefined || type === 'n' ? tidyNumber(value) : value;
  };
  const parts = findAll(workbook, 'sheet').flatMap(({ attributes: { name = '', id = '', state } }): ParsedPart[] => {
    const sheet = archive.xml(links.get(id) ?? '');
    if (!sheet || state === 'hidden' || state === 'veryHidden') return [];
    const rows: string[][] = [];
    for (const row of elements(find(sheet, 'sheetData')).filter((each) => each.name === 'row')) {
      const cells: string[] = [];
      for (const cell of elements(row).filter((each) => each.name === 'c')) {
        const column = columnOf(cell.attributes['r']) ?? cells.length;
        while (cells.length < column) cells.push('');
        cells[column] = escapeText(valueOf(cell));
      }
      rows.push(cells);
    }
    return [{ name, markdown: tableOf(trimRows(rows)) }];
  });
  return { ...archive.properties(), parts };
}

function columnOf(place: string | undefined): number | null {
  const letters = /^[A-Z]+/.exec(place ?? '')?.[0];
  return letters ? [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 : null;
}
const tidyNumber = (value: string) => (/\.\d{12,}/.test(value) || /e/i.test(value) ? String(Number(Number(value).toPrecision(12))) : value);

function dateStyles(styles: XmlElement | undefined): (style: number) => boolean {
  // 따옴표 안의 글자와 [빨강] 같은 것을 빼고 y, m, d가 있으면 날짜다
  const custom = new Set(findAll(styles, 'numFmt').filter(({ attributes }) => /[yd]/i.test((attributes['formatCode'] ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))).map(({ attributes }) => Number(attributes['numFmtId'])));
  const formats = elements(find(styles, 'cellXfs')).map(({ attributes }) => Number(attributes['numFmtId'] ?? 0));
  return (style) => DATE_FORMATS.has(formats[style] ?? 0) || custom.has(formats[style] ?? 0);
}
/** 1899-12-30부터 센 날수 */
function dateText(days: number): string {
  if (!Number.isFinite(days)) return '';
  const iso = new Date(Date.UTC(1899, 11, 30) + Math.round(days * 86_400) * 1000).toISOString();
  return days % 1 === 0 ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}
