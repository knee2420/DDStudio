import { createBudgetWatcher, createFlightRecorder, createTelemetry } from 'telemetry';
import { createRenderMeter, observeBrowser, observeFrames, untilPainted } from 'telemetry/browser';
import { setUnexpectedErrorHandler } from '../../../base/common/event';
import type { IContractChannel } from '../../ipc/common/ipc';
import { APP_FLOW, AppendTelemetry, AppShown, setActiveTelemetry, toTelemetryService, type ITelemetryService, type LiveTelemetrySnapshot } from '../common/telemetry';

export interface WindowTelemetry {
  readonly service: ITelemetryService;
  /** 본체와 이어지면 부른다. 그 뒤로 남긴 것이 파일에 간다 */
  connect(channel: Pick<IContractChannel, 'notify'>): void;
}

/** 화면 쪽. 프레임·LoAF·React 커밋·블랙박스 버퍼를 함께 재서 본체로 보낸다 */
export function createWindowTelemetry(traceparent: string): WindowTelemetry {
  let channel: Pick<IContractChannel, 'notify'> | undefined;
  const recorder = createFlightRecorder({ windowMs: 30_000, maxRecords: 4_000 });
  const telemetry = createTelemetry({ service: 'window', sinks: [recorder.sink] });
  const budgetSink = createBudgetWatcher(telemetry, { cooldownMs: 5_000 });
  telemetry.addSink(budgetSink);

  const renderMeter = createRenderMeter(telemetry, { slowCommitMs: 16, reportEveryMs: 5_000 });
  let frameHandle: ReturnType<typeof observeFrames> | null = null;

  const liveSnapshot = (): LiveTelemetrySnapshot => {
    const frame = frameHandle?.snapshot();
    const now = Date.now();
    return {
      enabled: true,
      fps: frame?.fps ?? 60,
      frameP50Ms: frame?.frameP50Ms ?? 16.7,
      frameP95Ms: frame?.frameP95Ms ?? 16.7,
      frameMaxMs: frame?.frameMaxMs ?? 16.7,
      jankFrames: frame?.jankFrames ?? 0,
      droppedFrames: frame?.droppedFrames ?? 0,
      heapMB: frame?.heapMB ?? null,
      domNodes: frame?.domNodes ?? 0,
      topRegions: renderMeter.topRegions(6),
      recentIncidents: recorder.recentIncidents(10).map(({ at, name, severity, value, threshold, unit }) => ({ at, name, severity, value, threshold, unit })),
      runningSpans: telemetry.running().map(({ name, at }) => ({ name, elapsedMs: Math.max(0, Math.round(now - at)) })),
    };
  };

  const service = toTelemetryService(telemetry, {
    settled: untilPainted,
    onFinish: (key) => key === APP_FLOW && channel?.notify(AppShown, {}),
    onReactRender: renderMeter.onRender,
    recordBurst: renderMeter.recordBurst,
    liveSnapshot,
    dumpBundle: (reason) => recorder.snapshot(reason),
  });
  setActiveTelemetry(service);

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
      frameHandle = observeFrames(telemetry, { reportEveryMs: 2_000, jankMs: 20, droppedMs: 50, memoryEveryMs: 10_000 });
      (globalThis as Record<string, unknown>)['__ddTelemetry'] = {
        snapshot: liveSnapshot,
        dump: (reason = 'devtools') => recorder.snapshot(reason),
        status: () => telemetry.status(),
      };
      // 창이 닫히기 전에 남은 것을 보낸다
      addEventListener('pagehide', () => {
        frameHandle?.stop();
        renderMeter.dispose();
        void telemetry.flush();
      });
      setUnexpectedErrorHandler((error) => {
        console.error(error);
        telemetry.log.error('받는 곳이 없는 실패', error);
      });
    },
  };
}
