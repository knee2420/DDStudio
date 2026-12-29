import type { FileChange, FileEntry, Uri } from 'contracts';
import type { Event } from '../../../../base/common/event';
import type { IDisposable } from '../../../../base/common/lifecycle';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export interface FileMove {
  from: Uri;
  to: Uri;
}

export type MoveParticipant = (move: FileMove) => Promise<(() => Promise<void>) | undefined>;

/** 화면에서 작업 폴더의 파일을 다루는 곳. 이름을 바꾸고 지우는 일은 열린 문서와 맞춰야 해서 여기만 지난다 */
export const IFileService = createServiceIdentifier<IFileService>('fileService');
export interface IFileService {
  /** event.files.changed */
  readonly onDidChange: Event<readonly FileChange[]>;
  readonly onDidMove: Event<FileMove>;
  readonly onDidTrash: Event<readonly Uri[]>;
  /** 옮기거나 지우기 전에 할 일. 쓰던 글을 먼저 저장한다 */
  onWillTouch(participant: (uris: readonly Uri[]) => Promise<void>): IDisposable;
  /**
   * 이름을 바꾸거나 옮길 때 함께 할 일. 옮기기 전에 부르고, 돌려준 것은 옮긴 뒤에 부른다.
   * 실패해도 옮기는 일은 한다
   */
  onWillMove(participant: MoveParticipant): IDisposable;
  list(uri: Uri, options?: { recursive?: boolean }): Promise<FileEntry[]>;
  /** 폴더 목록을 읽지 않고 하나만 본다. 목록에 없을 것이면 null */
  find(uri: Uri): Promise<FileEntry | null>;
  read(uri: Uri): Promise<{ content: string; version: string }>;
  readBytes(from: { uri: Uri } | { sourceId: string }): Promise<{ bytes: Uint8Array; version: string }>;
  write(uri: Uri, content: string, version: string | null): Promise<{ version: string }>;
  saveAttachment(document: Uri, name: string, bytes: Uint8Array): Promise<Uri>;
  createFolder(uri: Uri): Promise<void>;
  /** 이 폴더 바로 아래의 날짜 */
  times(uri: Uri): Promise<ReadonlyMap<Uri, { modifiedAt: number; createdAt: number }>>;
  copy(from: Uri, to: Uri): Promise<void>;
  /** 컴퓨터의 파일을 넣는다. 같은 이름이 있으면 번호를 붙인다 */
  importFile(folder: Uri, name: string, bytes: Uint8Array): Promise<Uri>;
  move(from: Uri, to: Uri): Promise<void>;
  trash(uris: readonly Uri[]): Promise<void>;
}
