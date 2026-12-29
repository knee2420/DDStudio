import { createAggregator, createTelemetry } from 'telemetry';
import { observeBrowser, observeFrames, untilPainted } from 'telemetry/browser';
import { setUnexpectedErrorHandler } from '../../../base/common/event';
import type { IContractChannel } from '../../ipc/common/ipc';
import { APP_FLOW, AppendTelemetry, AppShown, toTelemetryService, type ITelemetryService } from '../common/telemetry';

export interface WindowTelemetry {
  readonly service: ITelemetryService;
  /** 본체와 이어지면 부른다. 그 뒤로 남긴 것이 파일에 간다 */
  connect(channel: Pick<IContractChannel, 'notify'>): void;
}

/** 화면 쪽. 재서 본체로 보내기만 한다. 가리고, 견주고, 남기는 일은 본체가 한 번만 한다 */
export function createWindowTelemetry(traceparent: string): WindowTelemetry {
  let channel: Pick<IContractChannel, 'notify'> | undefined;
  const telemetry = createTelemetry({ service: 'window' });
  const service = toTelemetryService(telemetry, createAggregator(telemetry), {
    settled: untilPainted,
    onFinish: (key) => key === APP_FLOW && channel?.notify(AppShown, {}),
  });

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
      // 편집기가 블록마다 적는 종류의 이름(table, image …). 어느 블록 위에서 멈췄는지 남는다
      observeBrowser(telemetry, { pointedAttribute: 'data-content-type' });
      const stopFrames = observeFrames(telemetry);
      // 창이 닫히기 전에 남은 것을 보낸다
      addEventListener('pagehide', () => {
        stopFrames();
        void service.flush();
      });
      setUnexpectedErrorHandler((error) => {
        console.error(error);
        telemetry.log.error('받는 곳이 없는 실패', error);
      });
    },
  };
}
