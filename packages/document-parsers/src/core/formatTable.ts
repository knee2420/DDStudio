import type { ParserInfo } from '../contract/types';

/** 기본으로 읽는 형식. 읽는 코드는 없으므로 목록만 필요한 곳이 가볍게 쓴다. 읽는 코드는 `formats/index.ts`에서 잇는다 */
export const PARSED_FORMATS = [
  { id: 'docx', category: 'document', extensions: ['docx', 'docm'], mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], capabilities: ['read', 'assets', 'convert'] },
  { id: 'xlsx', category: 'spreadsheet', extensions: ['xlsx', 'xlsm'], mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], capabilities: ['read', 'convert'] },
  { id: 'pptx', category: 'presentation', extensions: ['pptx', 'pptm'], mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'], capabilities: ['read', 'assets', 'convert'] },
  { id: 'csv', category: 'table', extensions: ['csv', 'tsv'], mimeTypes: ['text/csv', 'text/tab-separated-values'], capabilities: ['read', 'convert'] },
  { id: 'hwpx', category: 'document', extensions: ['hwpx'], mimeTypes: ['application/haansofthwpx', 'application/hwp+zip'], capabilities: ['read', 'assets', 'convert'] },
  { id: 'epub', category: 'ebook', extensions: ['epub'], mimeTypes: ['application/epub+zip'], capabilities: ['read', 'assets', 'convert'] },
  { id: 'odt', category: 'document', extensions: ['odt'], mimeTypes: ['application/vnd.oasis.opendocument.text'], capabilities: ['read', 'assets', 'convert'] },
  { id: 'html', category: 'web', extensions: ['html', 'htm', 'xhtml'], mimeTypes: ['text/html', 'application/xhtml+xml'], capabilities: ['read', 'convert'] },
  { id: 'json', category: 'data', extensions: ['json', 'jsonl'], mimeTypes: ['application/json', 'application/x-ndjson'], capabilities: ['read', 'convert'] },
  { id: 'ipynb', category: 'document', extensions: ['ipynb'], mimeTypes: ['application/x-ipynb+json'], capabilities: ['read', 'convert'] },
  { id: 'subtitle', category: 'subtitle', extensions: ['srt', 'vtt'], mimeTypes: ['text/vtt', 'application/x-subrip'], capabilities: ['read', 'convert'] },
] as const satisfies readonly ParserInfo[];
