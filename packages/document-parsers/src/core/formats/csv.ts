import type { ParsedDocument } from '../../contract/types';
import { escapeText, tableOf, trimRows } from '../markdown';

export function parseCsv(bytes: Uint8Array): ParsedDocument {
  const text = decodeText(bytes).replace(/^\ufeff/, '');
  return { title: null, author: null, parts: [{ name: null, markdown: tableOf(trimRows(readRows(text, separatorOf(text)).map((row) => row.map(escapeText)))) }] };
}

/** 한국의 옛 엑셀은 EUC-KR로 저장한다 */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

/** 첫 줄에 가장 많이 나오는 것 */
function separatorOf(text: string): string {
  const [head = ''] = readRows(text, '\0', 1)[0] ?? [];
  return [',', '\t', ';'].map((mark) => ({ mark, count: head.split(mark).length })).sort((a, b) => b.count - a.count)[0]!.mark;
}

export function readRows(text: string, separator: string, most = Infinity): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let isQuoted = false;
  for (let index = 0; index < text.length && rows.length < most; index += 1) {
    const char = text[index]!;
    if (isQuoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') cell += text[(index += 1)];
      else isQuoted = false;
    } else if (char === '"' && cell === '') isQuoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += char;
  }
  if ((cell !== '' || row.length > 0) && rows.length < most) rows.push([...row, cell]);
  return rows;
}
