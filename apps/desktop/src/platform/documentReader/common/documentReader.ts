import type { Anchor, FormatInfo, OutlineItem, Piece } from 'contracts';
import { PARSED_FORMATS } from 'document-parsers/formats';
import { extensionOf } from '../../../base/common/path';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 열 파일. 내용이 바뀌면 version도 바뀐다 */
export interface ReadableFile {
  path: string;
  version: string;
  format: string;
}
export interface FileDescription {
  title: string | null;
  author: string | null;
  pages: number;
  /** 글이 없어 글자를 인식해야 하는 쪽 */
  emptyPages: number[];
  outline: OutlineItem[];
}
export interface RawPiece {
  kind: Piece['kind'];
  text: string;
  anchor: Anchor;
}

const TEXT_EXTENSIONS = ['md', 'markdown', 'txt', 'csv', 'tsv', 'html', 'htm'] as const;
const TEXT_SET = new Set<string>(TEXT_EXTENSIONS);
/** `document-parsers`가 읽는 형식 중 일반 텍스트 뷰어가 직접 여는 형식을 뺀 나머지 */
const PARSED_SOURCE_EXTENSIONS = PARSED_FORMATS.flatMap((format): string[] => [...format.extensions]).filter((ext) => !TEXT_SET.has(ext));

/** 여는 형식. 여는 코드는 `node/formats`에 하나씩 있다 */
export const SOURCE_FORMATS: readonly FormatInfo[] = [
  { id: 'pdf', extensions: ['pdf'], anchor: 'page', can: ['open', 'pieces', 'locate', 'capture', 'draw'] },
  { id: 'image', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'], anchor: 'page', can: ['open', 'capture', 'draw'] },
  { id: 'text', extensions: [...TEXT_EXTENSIONS], anchor: 'text', can: ['open', 'pieces', 'locate', 'draw'] },
  // 글로 바꿔 읽는다. 자리는 바꾼 글에서 센다
  { id: 'office', extensions: PARSED_SOURCE_EXTENSIONS, anchor: 'text', can: ['open', 'pieces', 'locate', 'draw'] },
];
/** 아직 열지 못하는 파일이면 null */
export const formatOf = (name: string): string | null => SOURCE_FORMATS.find((format) => format.extensions.includes(extensionOf(name)))?.id ?? null;
export const formatInfo = (id: string): FormatInfo | undefined => SOURCE_FORMATS.find((format) => format.id === id);

/** 문서로 바꾼 것. 그림의 주소는 저장한 뒤에 `placeImages`로 적는다 */
export interface ConvertedFile {
  markdown: string;
  images: { id: number; name: string; bytes: Uint8Array }[];
}

export const IDocumentReader = createServiceIdentifier<IDocumentReader>('documentReader');
/** 자료를 여는 곳. 큰 파일이 앱을 멈추지 않게 일꾼이 따로 연다 */
export interface IDocumentReader {
  describe(file: ReadableFile, signal?: AbortSignal): Promise<FileDescription>;
  readPieces(file: ReadableFile, pages: readonly number[], signal?: AbortSignal): Promise<{ page: number; pieces: RawPiece[] }[]>;
  /** 바꾼 글 전체. 쪽이 있는 자료는 `invalid` */
  readText(file: ReadableFile, signal?: AbortSignal): Promise<string>;
  /** 문서(Markdown)로 바꾼다. path는 컴퓨터의 절대 경로 */
  convert(path: string, signal?: AbortSignal): Promise<ConvertedFile>;
  /** 쪽 전체의 그림. 그림 파일이면 원래 그림 */
  pageImage(file: ReadableFile, page: number, width: number, signal?: AbortSignal): Promise<Uint8Array>;
}
