import { onUnexpectedError } from '../../base/common/event';
import { windowContributions } from '../../platform/instantiation/common/contributions';
import { getSingletonServices } from '../../platform/instantiation/common/extensions';
import { InstantiationService } from '../../platform/instantiation/common/instantiation';
import { IAgentChannel, IWorkbenchChannel } from '../../platform/ipc/common/channels';
import { connectToHosts } from '../../platform/ipc/electron-browser/mainProcessService';
import { ILifecycleService } from '../../platform/lifecycle/common/lifecycle';
import { ISettingsService } from '../../platform/settings/common/settings';
import { renderWorkbench } from '../browser/workbench';

/** 화면을 켜는 차례 : 통로 → 서비스 → 설정 → 기능 → 그리기 */
export async function startDesktop(root: HTMLElement): Promise<void> {
  const { workbench, agent } = connectToHosts();
  const services = new InstantiationService(getSingletonServices(), [
    [IWorkbenchChannel, workbench],
    [IAgentChannel, agent],
  ]);
  await services.get(ISettingsService).load().catch(onUnexpectedError);
  // 창을 닫을지 묻는 말에 답할 준비부터 한다
  services.get(ILifecycleService);
  windowContributions.start(services);
  renderWorkbench(root, services);
}
