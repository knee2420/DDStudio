import type { Uri } from 'contracts';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export interface FoundDocument {
  uri: Uri;
  name: string;
  folder: string;
}

/** 작업 폴더의 파일 이름들. `[[문서]]`가 어느 파일인지 여기서 정한다 */
export const IDocumentIndex = createServiceIdentifier<IDocumentIndex>('documentIndex');
export interface IDocumentIndex {
  all(): Promise<readonly Uri[]>;
  /** 이름이나 경로로. 여럿이면 쓰는 문서와 가까운 것 */
  resolve(target: string, from: Uri | null): Promise<Uri | null>;
  /** 기다릴 수 없는 곳에서. 아직 목록이 없으면 적힌 그대로 */
  resolveNow(target: string, from: Uri | null): Uri;
  search(query: string): Promise<FoundDocument[]>;
  /** 링크에 적을 이름. 같은 이름이 또 있으면 경로를 쓴다 */
  linkTo(uri: Uri): Promise<string>;
}
