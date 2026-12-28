import type { Launcher } from 'process-host';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 따로 띄우는 일꾼. 이름은 빌드한 파일의 이름과 같다 */
export type WorkerName = 'documentReader' | 'webContent' | 'agentHost';

export const IUtilityProcess = createServiceIdentifier<IUtilityProcess>('utilityProcess');
/** 일꾼을 띄우는 법. 쓰는 쪽은 Electron을 모른다 */
export interface IUtilityProcess {
  launcher(worker: WorkerName): Launcher;
}
