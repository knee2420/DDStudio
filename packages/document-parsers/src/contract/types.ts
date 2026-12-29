export const DOCUMENT_FORMATS = ['docx', 'xlsx', 'pptx', 'csv', 'hwpx', 'epub'] as const;
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];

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
