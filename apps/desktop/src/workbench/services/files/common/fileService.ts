import type { FileChange, FileEntry, Uri } from 'contracts';
import type { Event } from '../../../../base/common/event';
import type { IDisposable } from '../../../../base/common/lifecycle';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export interface FileMove {
  from: Uri;
  to: Uri;
}

/** 옮기면서 함께 고친 링크 */
export interface MoveEffects {
  links: number;
  documents: number;
  /** 링크를 고치지 못한 문서 */
  failed: readonly Uri[];
}

export type MoveParticipant = (moves: readonly FileMove[]) => Promise<(() => Promise<MoveEffects | void>) | undefined>;

/** 화면에서 작업 폴더의 파일을 다루는 곳. 이름을 바꾸고 지우는 일은 열린 문서와 맞춰야 해서 여기만 지난다 */
export const IFileService = createServiceIdentifier<IFileService>('fileService');
export interface IFileService {
  /** event.files.changed */
  readonly onDidChange: Event<readonly FileChange[]>;
  /** 여러 개를 옮기면 모두 옮긴 뒤에 하나씩 알린다 */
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
  /** 한 번에 옮긴다. 하나라도 옮기지 못하면 모두 제자리에 둔다 */
  moveAll(moves: readonly FileMove[]): Promise<MoveEffects>;
  trash(uris: readonly Uri[]): Promise<void>;
}
