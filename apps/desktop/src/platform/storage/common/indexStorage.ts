import type { IndexStore } from 'local-store';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 작업 폴더마다 색인 파일 하나. 기록을 담는 DB와 따로 두어, 지우고 다시 만들어도 잃는 것이 없다 */
export const IIndexStorageService = createServiceIdentifier<IIndexStorageService>('indexStorageService');
export interface IIndexStorageService {
  /** 쓰고 나면 닫는다 */
  open(workspaceId: string): IndexStore;
  /** 닫은 뒤에 부른다 */
  delete(workspaceId: string): void;
}
