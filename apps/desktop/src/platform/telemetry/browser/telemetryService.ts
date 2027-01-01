import { createAggregator, createTelemetry } from 'telemetry';
import { observeBrowser, observeFrames, untilPainted } from 'telemetry/browser';
import type { IContractChannel } from '../../ipc/common/ipc';
import { APP_FLOW, AppendTelemetry, AppShown, toTelemetryService, type ITelemetryService } from '../common/telemetry';

export interface WindowTelemetry {
  readonly service: ITelemetryService;
  /** 본체와 이어지면 부른다. 그 뒤로 남긴 것이 파일에 간다 */
  connect(channel: Pick<IContractChannel, 'notify'>): void;
}

const placeOf = (target: EventTarget | null): string => {
  if (!(target instanceof Element)) return 'other';
  if (target.closest('[contenteditable="true"]')) return 'editor';
  if (target.closest('input, textarea')) return 'field';
  return target.closest('button, a, [role="button"], [role="tab"], [role="treeitem"], [role^="menuitem"], [role="option"]') ? 'control' : 'other';
};
/** 누르고 적은 횟수만 센다. 무엇을 적었는지와 무엇을 눌렀는지의 글은 남기지 않는다. 명령의 이름은 `commands.*`에 있다 */
function countActs(telemetry: Pick<ITelemetryService, 'count'>): void {
  // 기능이 이벤트를 멈춰도 세도록 내려가는 길에서 듣는다
  addEventListener('click', ({ target }) => telemetry.count('web.clicks', 1, { place: placeOf(target) }), { capture: true, passive: true });
  addEventListener('input', ({ target }) => telemetry.count('web.inputs', 1, { place: placeOf(target) }), { capture: true, passive: true });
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
      countActs(service);
      // 창이 닫히기 전에 남은 것을 보낸다
      addEventListener('pagehide', () => {
        stopFrames();
        void service.flush();
      });
    },
  };
}
