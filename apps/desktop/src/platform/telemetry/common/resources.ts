import type { OutsideProcess } from 'telemetry/node';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface ResourceReading {
  /** 앱만 쓰는 메모리의 합. 모르면 null */
  privateMB: number | null;
  processes: number;
  /** 에이전트가 보는 숨은 창 */
  hiddenPages: number;
  /** 앱이 띄운 다른 프로그램. 바깥 에이전트 */
  outside: readonly OutsideProcess[];
}
export const IResourceProbe = createServiceIdentifier<IResourceProbe>('resourceProbe');
/** 앱이 지금 붙들고 있는 것. 재지 않을 때는 null이다 */
export interface IResourceProbe {
  read(): Promise<ResourceReading | null>;
}
registerSingleton(IResourceProbe, class implements IResourceProbe {
  read = async () => null;
}, []);
