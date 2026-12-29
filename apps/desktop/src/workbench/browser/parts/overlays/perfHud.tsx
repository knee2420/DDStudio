import './perfHud.css';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useState } from 'react';
import { ObservableValue } from '../../../../base/common/observable';
import { useObservable } from '../../../../base/browser/useObservable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import {
  CaptureCpuProfile,
  DumpTelemetry,
  GetProcessSnapshot,
  ITelemetryService,
  type LiveTelemetrySnapshot,
} from '../../../../platform/telemetry/common/telemetry';
import { Icon } from '../../icons';
import { registerOverlay } from '../../overlays';

export const TogglePerfHud = defineCommand('telemetry.toggleHud');
const hudOpen = new ObservableValue(false);

registerAction(
  TogglePerfHud,
  {
    title: '성능 진단 HUD 열기 · 닫기',
    icon: 'inspect',
    keybinding: 'Ctrl+Shift+Alt+P',
    menus: [{ id: MenuId.AppView, group: '9_diagnostics', order: 1 }],
  },
  () => hudOpen.set(!hudOpen.get()),
);

interface ProcessSnap {
  processes: { type: string; pid: number; cpuPercent: number; memoryMB: number }[];
  mainHeapMB: number;
  mainRssMB: number;
  recentIncidents: number;
}

/** 실시간 성능 진단 HUD. 닫혀 있을 때는 타이머도 렌더도 0 비용이다 */
function PerfHud() {
  const open = useObservable(hudOpen);
  if (!open) return null;
  return <PerfHudBody onClose={() => hudOpen.set(false)} />;
}

function PerfHudBody({ onClose }: { onClose: () => void }) {
  const telemetry = useService(ITelemetryService);
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const [snap, setSnap] = useState<LiveTelemetrySnapshot>(() => telemetry.liveSnapshot());
  const [proc, setProc] = useState<ProcessSnap | null>(null);
  const [busy, setBusy] = useState<'dump' | 'cpu' | null>(null);

  useEffect(() => {
    const refresh = () => {
      setSnap(telemetry.liveSnapshot());
      if (telemetry.enabled) {
        void channel.call(GetProcessSnapshot, {}).then(setProc, () => undefined);
      }
    };
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [telemetry, channel]);

  const dump = async () => {
    setBusy('dump');
    try {
      const rendererBundle = telemetry.dumpBundle('hud-manual');
      const res = await channel.call(DumpTelemetry, { reason: 'hud-manual', rendererBundle });
      if (res.path) notifications.info('30초 블랙박스 덤프 저장 완료', { detail: `${res.path} (${Math.round(res.bytes / 1024)} KB · 사건 ${res.incidents}건)` });
      else notifications.info('텔레메트리가 꺼져 있습니다', { detail: '개발 모드 또는 --telemetry 플래그로 실행해 주세요' });
    } catch (error) {
      notifications.error(error, '블랙박스 덤프 저장 실패');
    } finally {
      setBusy(null);
    }
  };

  const profile = async () => {
    setBusy('cpu');
    try {
      const res = await channel.call(CaptureCpuProfile, { durationMs: 5000 });
      if (res.path) notifications.info('5초 CPU 프로파일 저장 완료', { detail: `${res.path} (${Math.round(res.bytes / 1024)} KB)` });
      else notifications.info('텔레메트리가 꺼져 있습니다', { detail: '개발 모드 또는 --telemetry 플래그로 실행해 주세요' });
    } catch (error) {
      notifications.error(error, 'CPU 프로파일 채집 실패');
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside className="app-perf-hud" aria-label="성능 진단 HUD">
      <header>
        <strong>성능 진단 HUD</strong>
        <Button size="xs" variant="ghost" aria-label="닫기" onClick={onClose}>
          <Icon name="close" size={12} />
        </Button>
      </header>

      {!snap.enabled ? (
        <p style={{ margin: 0 }}>텔레메트리가 비활성화되어 있습니다 (`pnpm dev` 또는 `--telemetry`로 실행).</p>
      ) : (
        <>
          <div className="app-perf-grid">
            <div className="app-perf-cell" data-danger={snap.fps < 30 || undefined} data-warn={(snap.fps >= 30 && snap.fps < 45) || undefined}>
              <small>FPS</small>
              <strong>{snap.fps}</strong>
            </div>
            <div className="app-perf-cell" data-danger={snap.frameP95Ms >= 50 || undefined} data-warn={(snap.frameP95Ms >= 24 && snap.frameP95Ms < 50) || undefined}>
              <small>Frame p95</small>
              <strong>{snap.frameP95Ms} ms</strong>
            </div>
            <div className="app-perf-cell" data-warn={snap.jankFrames > 0 || undefined}>
              <small>Jank / Drop</small>
              <strong>{snap.jankFrames} / {snap.droppedFrames}</strong>
            </div>
            <div className="app-perf-cell">
              <small>Renderer Heap</small>
              <strong>{snap.heapMB !== null ? `${snap.heapMB} MB` : '—'}</strong>
            </div>
            <div className="app-perf-cell">
              <small>DOM Nodes</small>
              <strong>{snap.domNodes.toLocaleString()}</strong>
            </div>
            <div className="app-perf-cell">
              <small>Main RSS</small>
              <strong>{proc ? `${proc.mainRssMB} MB` : '—'}</strong>
            </div>
          </div>

          {proc && proc.processes.length > 0 && (
            <div className="app-perf-section">
              <h4>Processes (CPU / RAM)</h4>
              {proc.processes.slice(0, 6).map((p) => (
                <div key={p.pid} className="app-perf-row">
                  <span>{p.type} #{p.pid}</span>
                  <span>{p.cpuPercent.toFixed(1)}% · {Math.round(p.memoryMB)} MB</span>
                </div>
              ))}
            </div>
          )}

          {snap.topRegions.length > 0 && (
            <div className="app-perf-section">
              <h4>React Profiler (최근 창)</h4>
              {snap.topRegions.map((r) => (
                <div key={r.id} className="app-perf-row">
                  <span>{r.id} ({r.commits})</span>
                  <span>p95 {r.p95Ms}ms · max {r.maxMs}ms</span>
                </div>
              ))}
            </div>
          )}

          {snap.recentIncidents.length > 0 && (
            <div className="app-perf-section">
              <h4>최근 성능 사건 ({snap.recentIncidents.length})</h4>
              {snap.recentIncidents.slice(0, 5).map((inc, i) => (
                <div key={`${inc.at}-${i}`} className="app-perf-row" data-severity={inc.severity}>
                  <span>{inc.name}</span>
                  <span>{inc.value}{inc.unit}</span>
                </div>
              ))}
            </div>
          )}

          <div className="app-perf-actions">
            <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => void dump()}>
              {busy === 'dump' ? '저장 중…' : '30초 블랙박스 덤프'}
            </Button>
            <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => void profile()}>
              {busy === 'cpu' ? '채집 중(5초)…' : '5초 CPU 프로파일'}
            </Button>
          </div>
        </>
      )}
    </aside>
  );
}

registerOverlay({ id: 'perfHud', component: PerfHud });
