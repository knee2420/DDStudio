import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export const ISecretStorage = createServiceIdentifier<ISecretStorage>('secretStorage');
/** API 키처럼 남이 보면 안 되는 값. 운영체제의 열쇠로 잠가 둔다. 화면에는 값을 보내지 않는다 */
export interface ISecretStorage {
  has(name: string): Promise<boolean>;
  /** 없거나, 다른 컴퓨터에서 잠근 것이라 열 수 없으면 null */
  get(name: string): Promise<string | null>;
  /** 이 컴퓨터에서 잠글 수 없으면 `io_error`. 잠그지 않은 채로는 남기지 않는다 */
  set(name: string, value: string): Promise<void>;
  delete(name: string): Promise<void>;
}
