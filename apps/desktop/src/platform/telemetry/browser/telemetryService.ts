import { createTelemetry } from 'telemetry';
import { observeBrowser, untilPainted } from 'telemetry/browser';
import { setUnexpectedErrorHandler } from '../../../base/common/event';
import type { IContractChannel } from '../../ipc/common/ipc';
import { APP_FLOW, AppendTelemetry, AppShown, toTelemetryService, type ITelemetryService } from '../common/telemetry';

export interface WindowTelemetry {
  readonly service: ITelemetryService;
  /** 본체와 이어지면 부른다. 그 뒤로 남긴 것이 파일에 간다 */
  connect(channel: Pick<IContractChannel, 'notify'>): void;
}

/** 화면 쪽. 재서 본체로 보낸다. traceparent는 본체가 재던 앱 켜기의 이음표다 */
export function createWindowTelemetry(traceparent: string): WindowTelemetry {
  let channel: Pick<IContractChannel, 'notify'> | undefined;
  const telemetry = createTelemetry({ service: 'window' });
  const service = toTelemetryService(telemetry, { settled: untilPainted, onFinish: (key) => key === APP_FLOW && channel?.notify(AppShown, {}) });

  // 화면만 다시 읽은 것은 앱을 켠 것이 아니다
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const isReload = navigation?.type === 'reload';
  const scripts = { at: performance.timeOrigin };
  const opening = service.flows.begin(APP_FLOW, isReload ? 'app.reload' : 'app.workbench', { ...scripts, parent: !isReload && traceparent ? { traceparent } : null });
  const loading = opening.start('app.scripts', scripts);

  return {
    service,
    connect(to) {
      channel = to;
      telemetry.addSink({ id: 'host', write: (records) => to.notify(AppendTelemetry, { records: [...records] }) });
      loading.end();
      observeBrowser(telemetry);
      // 창이 닫히기 전에 남은 것을 보낸다
      addEventListener('pagehide', () => void telemetry.flush());
      setUnexpectedErrorHandler((error) => {
        console.error(error);
        telemetry.log.error('받는 곳이 없는 실패', error);
      });
    },
  };
}
