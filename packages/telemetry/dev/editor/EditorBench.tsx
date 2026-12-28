import { Button } from 'design-kit/core/inputs/button';
import 'editor-blocknote/react';
import { useEffect, useRef, useState } from 'react';
import type { TelemetryRecord } from '../../src/index';
import { TraceView } from '../../src/react';
import type { DocumentKind } from './documents';
import { ReportView } from './ReportView';
import { runMeasurement, type MeasurementPlan } from './runMeasurement';

const PLANS = {
  quick: { label: '빠르게 (100 · 500블록)', sizes: [100, 500], rounds: 2, keys: 4 },
  full: { label: '제대로 (100 · 500 · 2,000블록)', sizes: [100, 500, 2000], rounds: 5, keys: 8 },
} as const satisfies Record<string, Pick<MeasurementPlan, 'sizes' | 'rounds' | 'keys'> & { label: string }>;
type PlanName = keyof typeof PLANS;

export function EditorBench({ log }: { log: (message: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const running = useRef<AbortController | null>(null);
  const [planName, setPlanName] = useState<PlanName>('full');
  const [kind, setKind] = useState<DocumentKind>('mixed');
  const [withPanels, setWithPanels] = useState(true);
  const [step, setStep] = useState<string | null>(null);
  const [records, setRecords] = useState<readonly TelemetryRecord[]>([]);
  // 페이지를 떠나면 그만둔다
  useEffect(() => () => running.current?.abort(), []);

  const run = async () => {
    const control = (running.current = new AbortController());
    const startedAt = performance.now();
    setRecords([]);
    setStep('준비하는 중');
    try {
      const { sizes, rounds, keys } = PLANS[planName];
      setRecords(await runMeasurement({ kind, sizes, rounds, keys, withPanels }, { box: box.current!, signal: control.signal, onStep: (done, all) => setStep(`${all}번 중 ${done + 1}번째`) }));
      log(`다 쟀습니다. ${((performance.now() - startedAt) / 1000).toFixed(1)}초 걸렸습니다`);
    } catch (error) {
      log(control.signal.aborted ? '그만두었습니다' : `실패: ${(error as Error).message}`);
    } finally {
      setStep(null);
    }
  };

  const isRunning = step !== null;
  return (
    <>
      <div className="db-row">
        <select aria-label="길이" disabled={isRunning} value={planName} onChange={(event) => setPlanName(event.target.value as PlanName)}>
          {Object.entries(PLANS).map(([name, { label }]) => <option key={name} value={name}>{label}</option>)}
        </select>
        <select aria-label="문서" disabled={isRunning} value={kind} onChange={(event) => setKind(event.target.value as DocumentKind)}>
          <option value="mixed">여러 블록을 섞은 문서</option>
          <option value="text">문단만 있는 문서</option>
        </select>
        <label><input type="checkbox" disabled={isRunning} checked={withPanels} onChange={(event) => setWithPanels(event.target.checked)} /> 목차·글자 수·속성도 띄우기</label>
        {isRunning ? <Button size="sm" onClick={() => running.current?.abort()}>그만두기</Button> : <Button size="sm" variant="primary" onClick={() => void run()}>재기</Button>}
        {isRunning && <span role="status">{step}</span>}
      </div>
      <div ref={box} className="tm-stage" hidden={!isRunning} />
      {records.length > 0 && (
        <>
          <ReportView records={records} />
          <details>
            <summary>한 번씩 자세히 보기</summary>
            <TraceView records={records} />
          </details>
        </>
      )}
    </>
  );
}
