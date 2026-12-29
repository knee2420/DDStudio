import { DOCUMENT_FORMATS, ParseError, type DocumentFormat, type ParsedDocument } from '../contract/types';
import { FORMATS } from './formats';

/** 같은 파일에서 나오는 글이 달라지게 고치면 올린다. 앱이 다시 읽는다 */
export const PARSER_VERSION = '1';

/** 이름만 보고. 모르는 형식이면 null */
export function formatOf(name: string): DocumentFormat | null {
  const extension = /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
  return DOCUMENT_FORMATS.find((format) => FORMATS[format].extensions.includes(extension)) ?? null;
}

export function parseDocument(format: DocumentFormat, bytes: Uint8Array): ParsedDocument {
  const found = FORMATS[format] as (typeof FORMATS)[DocumentFormat] | undefined;
  if (!found) throw new ParseError('unsupported', `읽지 못하는 형식입니다: ${format}`);
  try {
    return found.parse(bytes);
  } catch (error) {
    throw error instanceof ParseError ? error : new ParseError('broken', '파일을 읽지 못했습니다', { cause: error });
  }
}
