export const DOCUMENT_FORMATS = ['docx', 'xlsx', 'pptx', 'csv', 'hwpx', 'epub'] as const;
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];

export type ParserCategory = 'document' | 'spreadsheet' | 'presentation' | 'table' | 'ebook' | 'web' | 'data' | 'subtitle';
export type ParserCapability = 'read' | 'assets' | 'convert';

/** 시트, 슬라이드, 장 하나 */
export interface ParsedPart {
  name: string | null;
  markdown: string;
}
export interface ParsedDocument {
  title: string | null;
  author: string | null;
  parts: ParsedPart[];
}

/** 형식 하나를 알아보는 데 필요한 것 */
export interface ParserInfo {
  id: string;
  category: ParserCategory;
  extensions: readonly string[];
  mimeTypes?: readonly string[];
  capabilities: readonly ParserCapability[];
}
export interface ParseOptions {
  /** 파일 이름. 확장자마다 읽는 법이 조금 다른 형식(json, jsonl)이 본다 */
  name?: string;
  /** 그림이 있던 자리에 적을 것. 넣지 않으면 그림은 빠진다. path는 파일 안의 경로 */
  imageAt?: (path: string, alt?: string) => string;
}
export interface DocumentParserSpec extends ParserInfo {
  parse(bytes: Uint8Array, options?: ParseOptions): ParsedDocument;
}

export interface ConvertDocumentOptions {
  /** 확장자로 형식을 알아보고, 제목이 없는 문서의 제목이 된다 */
  name: string;
  format?: string;
}
export interface ConvertedImage {
  /** 글 안의 자리와 잇는 번호 */
  id: number;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}
export interface ConvertedDocument {
  format: string;
  title: string | null;
  author: string | null;
  /** 그림의 주소는 아직 비어 있다. 저장한 뒤 `placeImages`로 적는다 */
  markdown: string;
  images: ConvertedImage[];
}

export type ParseErrorCode = 'broken' | 'locked' | 'unsupported' | 'too_large';
export class ParseError extends Error {
  override readonly name = 'ParseError';
  constructor(
    readonly code: ParseErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
