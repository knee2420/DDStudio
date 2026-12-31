import type { Uri } from 'contracts';
import type { Event } from '../../../../base/common/event';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export interface FoundDocument {
  uri: Uri;
  name: string;
  folder: string;
}

/** 작업 폴더의 파일 이름들. `[[문서]]`가 어느 파일인지 기다리지 않고 답하려고 화면에도 둔다. 규칙은 본체와 같다 */
export const IDocumentIndex = createServiceIdentifier<IDocumentIndex>('documentIndex');
export interface IDocumentIndex {
  all(): Promise<readonly Uri[]>;
  /** 빈 폴더를 포함한 작업 폴더 안의 모든 디렉토리 경로 */
  allFolders(): Promise<readonly Uri[]>;
  /** 이름이나 경로로. 여럿이면 쓰는 문서와 가까운 것 */
  resolve(target: string, from: Uri | null): Promise<Uri | null>;
  /** 기다릴 수 없는 곳에서. 아직 목록이 없으면 적힌 그대로 */
  resolveNow(target: string, from: Uri | null): Uri;
  /** 목록을 아직 모르면 있는 것으로 본다 */
  isMissing(target: string, from: Uri | null): boolean;
  /** 곧 생길 파일. 아직 없어도 있는 것으로 본다. 적힌 이름이 이 경로와 같을 때만이다 */
  expect(uris: readonly Uri[]): void;
  /** 파일이 생기거나 없어져서 답이 달라질 수 있다 */
  readonly onDidChange: Event<void>;
  search(query: string): Promise<FoundDocument[]>;
  /** 링크에 적을 이름. 같은 이름이 또 있으면 경로를 쓴다 */
  linkTo(uri: Uri): Promise<string>;
  /** 아는 데까지로 바로 */
  linkToNow(uri: Uri): string;
}
