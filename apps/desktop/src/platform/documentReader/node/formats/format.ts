import type { FileDescription, RawPiece } from '../../common/documentReader';

/** 열어 둔 파일 하나 */
export interface OpenedFile {
  describe(): Promise<FileDescription>;
  pieces(page: number): Promise<RawPiece[]>;
  /** 글로 읽는 형식에만 있다 */
  text?(): string;
  pageImage(page: number, width: number): Promise<Uint8Array>;
  close(): Promise<void>;
}
export type OpenFormat = (bytes: Uint8Array, name: string) => Promise<OpenedFile>;
