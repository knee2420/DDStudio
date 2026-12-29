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
import { CaptureCpuProfile, GetDiagnostics, ITelemetryService, SaveCapture, type Diagnostics } from '../../../../platform/telemetry/common/telemetry';
import { Icon } from '../../icons';
import { registerOverlay } from '../../overlays';

export const TogglePerfHud = defineCommand('telemetry.toggleHud');
const hudOpen = new ObservableValue(false);

registerAction(
  TogglePerfHud,
  {
    title: '성능 진단 열기 · 닫기',
    icon: 'inspect',
    keybinding: 'Ctrl+Shift+Alt+P',
    menus: [{ id: MenuId.AppView, group: '9_diagnostics', order: 1 }],
  },
  () => hudOpen.set(!hudOpen.get()),
);

/** 요즘의 상태를 보여 준다. 닫혀 있으면 아무것도 하지 않는다. 값은 모두 본체의 최근 30초 기록에서 온다 */
function PerfHud() {
  const open = useObservable(hudOpen);
  return open ? <PerfHudBody onClose={() => hudOpen.set(false)} /> : null;
}

const mb = (value: number | null) => (value === null ? '—' : `${Math.round(value)} MB`);

function PerfHudBody({ onClose }: { onClose: () => void }) {
  const telemetry = useService(ITelemetryService);
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const [state, setState] = useState<Diagnostics | null>(null);
  const [busy, setBusy] = useState<'bundle' | 'cpu' | null>(null);

  useEffect(() => {
    if (!telemetry.enabled) return;
    let isOver = false;
    const refresh = () => void channel.call(GetDiagnostics, {}).then(({ diagnostics }) => !isOver && setState(diagnostics), () => undefined);
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      isOver = true;
      clearInterval(timer);
    };
  }, [telemetry, channel]);

  const save = async (kind: 'bundle' | 'cpu') => {
    setBusy(kind);
    try {
      // 화면에 남아 있던 것까지 담는다
      await telemetry.flush();
      const { capture } = kind === 'bundle' ? await channel.call(SaveCapture, { reason: 'manual' }) : await channel.call(CaptureCpuProfile, { durationMs: 5000 });
      if (capture) notifications.info(kind === 'bundle' ? '직전 30초를 저장했습니다' : 'CPU 프로파일을 저장했습니다', { detail: `${capture.path} (${Math.round(capture.bytes / 1024)} KB)` });
    } catch (error) {
      notifications.error(error, '저장하지 못했습니다');
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside className="app-perf-hud" aria-label="성능 진단">
      <header>
        <strong>성능 진단</strong>
        <Button size="xs" variant="ghost" aria-label="닫기" onClick={onClose}><Icon name="close" size={12} /></Button>
      </header>
      {!telemetry.enabled && <p>재고 있지 않습니다. `pnpm dev`나 `--telemetry`로 켜면 잽니다.</p>}
      {state && (
        <>
          <div className="app-perf-grid">
            <Cell label="FPS" value={state.frames ? String(state.frames.fps) : '쉬는 중'} level={state.frames?.fpsLevel} />
            <Cell label="그리는 간격 p95" value={state.frames ? `${state.frames.p95Ms} ms` : '—'} level={state.frames?.p95Level} />
            <Cell label="늦음 / 건너뜀" value={state.frames ? `${state.frames.late} / ${state.frames.missed}` : '—'} />
            <Cell label="화면 메모리" value={mb(state.heapMB)} />
            <Cell label="화면 요소" value={state.domNodes?.toLocaleString() ?? '—'} />
            <Cell label="본체 메모리" value={mb(state.mainMemoryMB)} />
            <Cell label="앱만 쓰는 메모리" value={mb(state.privateMemoryMB)} />
          </div>
          <Section title="프로세스" rows={state.processes.slice(0, 6).map(({ type, pid, cpuPercent, memoryMB, privateMB }) => ({ key: String(pid), name: `${type} ${pid}`, value: `${cpuPercent.toFixed(1)}% · ${mb(privateMB ?? memoryMB)}` }))} />
          <Section title="다시 그린 영역 (최근 10초)" rows={state.regions.map(({ id, commits, p95Ms, maxMs }) => ({ key: id, name: `${id} (${commits})`, value: `p95 ${p95Ms}ms · 최대 ${maxMs}ms` }))} />
          <Section title="기준을 넘은 일" rows={state.incidents.slice(0, 5).map(({ at, name, severity, value, unit }, index) => ({ key: `${at}-${index}`, name, value: `${value} ${unit}`, severity }))} />
          {state.dropped > 0 && <p>남기지 못한 기록 {state.dropped}개</p>}
          <div className="app-perf-actions">
            <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => void save('bundle')}>{busy === 'bundle' ? '저장하는 중…' : '직전 30초 저장'}</Button>
            <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => void save('cpu')}>{busy === 'cpu' ? '5초 동안 재는 중…' : '본체 CPU 5초 재기'}</Button>
          </div>
        </>
      )}
    </aside>
  );
}

function Cell({ label, value, level }: { label: string; value: string; level?: 'warn' | 'critical' | null }) {
  return (
    <div className="app-perf-cell" data-warn={level === 'warn' || undefined} data-danger={level === 'critical' || undefined}>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
function Section({ title, rows }: { title: string; rows: readonly { key: string; name: string; value: string; severity?: 'warn' | 'critical' }[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="app-perf-section">
      <h4>{title}</h4>
      {rows.map(({ key, name, value, severity }) => <div key={key} className="app-perf-row" data-severity={severity}><span>{name}</span><span>{value}</span></div>)}
    </div>
  );
}

registerOverlay({ id: 'perfHud', component: PerfHud });
