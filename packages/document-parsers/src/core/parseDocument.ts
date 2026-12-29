import { ParseError, type DocumentParserSpec, type ParsedDocument, type ParseOptions } from '../contract/types';
import { parserRegistry } from './registry';

/** 같은 파일에서 나오는 글이 달라지게 고치면 올린다. 앱이 다시 읽는다 */
export const PARSER_VERSION = '1';

/** 이름만 보고. 모르는 형식이면 null */
export function formatOf(name: string): string | null {
  return parserRegistry.forName(name)?.id ?? null;
}

export function parseDocument(format: string, bytes: Uint8Array, options: ParseOptions = {}): ParsedDocument {
  const found = parserRegistry.get(format);
  if (!found) throw new ParseError('unsupported', `읽지 못하는 형식입니다: ${format}`);
  return parseWith(found, bytes, options);
}

/** 실패는 언제나 까닭이 있는 ParseError로 */
export function parseWith(spec: DocumentParserSpec, bytes: Uint8Array, options: ParseOptions): ParsedDocument {
  try {
    return spec.parse(bytes, options);
  } catch (error) {
    throw error instanceof ParseError ? error : new ParseError('broken', '파일을 읽지 못했습니다', { cause: error });
  }
}
