import { onUnexpectedError, setUnexpectedErrorHandler } from '../../base/common/event';
import { windowContributions } from '../../platform/instantiation/common/contributions';
import { getSingletonServices } from '../../platform/instantiation/common/extensions';
import { InstantiationService } from '../../platform/instantiation/common/instantiation';
import { IAgentChannel, IWorkbenchChannel } from '../../platform/ipc/common/channels';
import { connectToHosts } from '../../platform/ipc/electron-browser/mainProcessService';
import { ILifecycleService } from '../../platform/lifecycle/common/lifecycle';
import { createErrorReporter, ReportWindowError } from '../../platform/log/common/windowErrors';
import { ISettingsService } from '../../platform/settings/common/settings';
import { APP_FLOW, createIpcMeter, ITelemetryService, NoTelemetry, TELEMETRY_PARAM } from '../../platform/telemetry/common/telemetry';
import { renderWorkbench } from '../browser/workbench';

/** 화면을 켜는 차례 : 재는 도구 → 통로 → 서비스 → 설정 → 기능 → 그리기 */
export async function startDesktop(root: HTMLElement): Promise<void> {
  // 본체가 재고 있을 때만 주소에 있다. 아니면 재는 도구를 불러오지 않는다
  const traceparent = new URLSearchParams(location.search).get(TELEMETRY_PARAM);
  const measured = traceparent === null ? undefined : (await import('../../platform/telemetry/browser/telemetryService')).createWindowTelemetry(traceparent);
  const telemetry = measured?.service ?? new NoTelemetry();
  const { workbench, agent } = connectToHosts(createIpcMeter(telemetry));
  measured?.connect(workbench);
  // 재고 있지 않아도 실패는 이 컴퓨터의 로그에 남긴다
  const report = createErrorReporter((error) => workbench.notify(ReportWindowError, { error }));
  setUnexpectedErrorHandler((error) => {
    console.error(error);
    report(error);
    telemetry.log.error('받는 곳이 없는 실패', error);
  });
  addEventListener('error', (event) => report(event.error ?? event.message));
  addEventListener('unhandledrejection', (event) => report(event.reason));
  const services = new InstantiationService(getSingletonServices(), [
    [IWorkbenchChannel, workbench],
    [IAgentChannel, agent],
    [ITelemetryService, telemetry],
  ]);
  const opening = telemetry.flows.within(APP_FLOW);
  await opening.measure('app.settings', () => services.get(ISettingsService).load()).catch(onUnexpectedError);
  // 창을 닫을지 묻는 말에 답할 준비부터 한다
  services.get(ILifecycleService);
  opening.measure('app.contributions', () => windowContributions.start(services));
  opening.measure('app.render', () => renderWorkbench(root, services));
}
