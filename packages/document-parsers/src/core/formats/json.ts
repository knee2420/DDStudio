import { ParseError, type ParsedDocument, type ParseOptions } from '../../contract/types';
import { codeBlock, escapeText, tableOf, trimRows } from '../markdown';

/** JSON / JSONL 구조화 데이터를 표 또는 코드 블록 Markdown으로 읽는다 */
export function parseJson(bytes: Uint8Array, { name }: ParseOptions = {}): ParsedDocument {
  const raw = new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, '').trim();
  const isJsonl = name?.toLowerCase().endsWith('.jsonl') ?? false;
  let value: unknown;
  try {
    value = isJsonl ? raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as unknown) : raw ? JSON.parse(raw) : null;
  } catch (error) {
    throw new ParseError('broken', '올바른 JSON 형식이 아닙니다', { cause: error });
  }
  return { title: null, author: null, parts: [{ name: null, markdown: formatValue(value) }] };
}

function formatValue(value: unknown): string {
  if (Array.isArray(value) && value.length > 0 && value.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
    const rows = value as Record<string, unknown>[];
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    if (keys.length > 0 && keys.length <= 16) {
      const table = trimRows([
        keys.map(escapeText),
        ...rows.map((row) => keys.map((key) => formatCell(row[key]))),
      ]);
      return tableOf(table);
    }
  }
  return codeBlock(JSON.stringify(value, null, 2), 'json');
}

function formatCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean') return escapeText(String(cell));
  return escapeText(JSON.stringify(cell));
}
