import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BookPage } from '../page';
import './checks.css';
import { NowBar, PaceButtons } from './NowBar';
import { Pacer, Stopped, type Pace } from './pacer';
import { Tester, type Step } from './tester';

export interface Check<D> {
  title: string;
  /** 무엇을 하는지. 사람이 직접 따라 할 수 있게 적는다 */
  steps: string;
  run: (t: Tester<D>) => Promise<void>;
}

export interface Feature<D> {
  order: number;
  title: string;
  /** 이 쪽의 기능을 한 줄로 */
  does: string;
  cannot: string;
  /** 우리가 부르는 이름 */
  ours: string;
  /** 바탕이 된 라이브러리나 원본에서의 이름 */
  original: string;
  /** 직접 해 볼 때 누르는 단추 */
  actions?: { label: string; run: (demo: D) => void }[];
  checks: Check<D>[];
}

export interface FeaturePagesOptions<D, F extends Feature<D>> {
  group: string;
  exportPath: string;
  /** 시험마다 새로 부른다. 앞 시험의 흔적이 남지 않아야 한다 */
  setup: (feature: F, log: (message: string) => void) => D;
  render: (demo: D) => ReactNode;
  dispose?: (demo: D) => void;
}

interface Result {
  steps: Step[];
  state: 'running' | 'done' | 'stopped';
  error?: string;
}
const passed = (r: Result) => !r.error && r.steps.every((step) => step.kind === 'do' || step.pass);

/** 다른 쪽으로 옮겨도 고른 속도를 지킨다 */
let lastPace: Pace = 'slow';

/** 기능 묶음 하나를 소개하고, 직접 써 보고, 시험하는 쪽을 만드는 함수를 돌려준다 */
export function featurePages<D, F extends Feature<D>>(options: FeaturePagesOptions<D, F>): (feature: F) => BookPage {
  return (feature) => ({
    group: options.group,
    order: 10 + feature.order,
    title: feature.title,
    badge: `시험 ${feature.checks.length}`,
    exportPath: options.exportPath,
    description: feature.does,
    render: (log) => <FeatureView options={options} feature={feature} log={log} />,
  });
}

function FeatureView<D, F extends Feature<D>>({ options, feature, log }: { options: FeaturePagesOptions<D, F>; feature: F; log: (message: string) => void }) {
  const [round, setRound] = useState(0);
  const [pace, setPace] = useState(lastPace);
  // 켤 때의 log 를 계속 쓴다. 기록이 늘 때마다 데모를 새로 켜지 않는다
  const latestLog = useRef(log);
  latestLog.current = log;
  const { demo, pacer } = useMemo(
    () => ({ demo: options.setup(feature, (message) => latestLog.current(message)), pacer: new Pacer(lastPace) }),
    [options, feature, round],
  );
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<Pacer>(null);
  const [total, setTotal] = useState(0);
  const [queue, setQueue] = useState<Check<D>[]>([]);
  const [results, setResults] = useState<Record<string, Result>>({});
  const current = queue[0];

  const changePace = (next: Pace) => {
    lastPace = next;
    setPace(next);
    pacer.setMode(next);
  };
  const start = (checks: Check<D>[]) => {
    setResults((prev) => Object.fromEntries(Object.entries(prev).filter(([title]) => !checks.some((c) => c.title === title))));
    setTotal(checks.length);
    setQueue(checks);
    setRound((n) => n + 1);
    if (lastPace !== 'fast') box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  // 시험마다 데모를 새로 켠다. 마지막 시험의 화면은 볼 수 있게 남긴다
  useEffect(() => {
    const check = queue[0];
    if (!check) return;
    const result: Result = { steps: [], state: 'running' };
    const update = (change: Partial<Result>) => {
      Object.assign(result, change);
      setResults((prev) => ({ ...prev, [check.title]: { ...result } }));
    };
    log(`시험 시작: ${check.title}`);
    update({});
    void (async () => {
      try {
        await check.run(new Tester(box.current!, demo, pacer, (step) => {
          update({ steps: [...result.steps, step] });
          latestLog.current(step.kind === 'do' ? `  할 일: ${step.text}` : `  확인(${step.pass ? '통과' : '실패'}): ${step.text}`);
        }));
        pacer.check();
        update({ state: 'done' });
      } catch (e) {
        if (e instanceof Stopped) {
          update({ state: 'stopped' });
          return setQueue([]);
        }
        update({ state: 'done', error: (e as Error).message });
      }
      latestLog.current(`${passed(result) ? '통과' : '실패'}: ${check.title}`);
      const rest = queue.slice(1);
      setQueue(rest);
      if (rest.length > 0) setRound((n) => n + 1);
    })();
  }, [round]);
  // StrictMode는 효과를 한 번 껐다 켜므로, 정말로 떠났는지 확인하고 정리한다
  useEffect(() => {
    shown.current = pacer;
    return () => {
      shown.current = null;
      setTimeout(() => {
        if (shown.current === pacer) return;
        pacer.stop();
        options.dispose?.(demo);
      });
    };
  }, [demo, pacer]);

  const done = Object.values(results).filter((r) => r.state === 'done');
  const failed = done.filter((r) => !passed(r)).length;
  const isBusy = queue.length > 0;
  return (
    <>
      <table className="db-spec-table db-checks">
        <tbody>
          {[
            ['하는 일', feature.does],
            ['못 하는 일', feature.cannot],
            ['우리가 부르는 이름', feature.ours],
            ['원래 이름', feature.original],
          ].map(([name, text]) => (
            <tr key={name}><th>{name}</th><td>{text}</td></tr>
          ))}
        </tbody>
      </table>

      <div className="db-row">
        {feature.actions?.map(({ label, run }) => <Button key={label} size="sm" disabled={isBusy} onClick={() => run(demo)}>{label}</Button>)}
        <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => setRound((n) => n + 1)}>처음부터</Button>
      </div>
      <div ref={box} data-testid="demo" key={`${feature.title}-${round}`}>{options.render(demo)}</div>

      <div className="db-row">
        <Button size="sm" variant="primary" disabled={isBusy} onClick={() => start(feature.checks)}>시험 모두 실행</Button>
        <PaceButtons pace={pace} onChange={changePace} />
        <Badge variant={failed ? 'danger' : done.length === feature.checks.length ? 'success' : 'neutral'} data-testid="summary">
          {feature.checks.length}개 중 통과 {done.length - failed} · 실패 {failed}
        </Badge>
      </div>
      {current && (
        <NowBar
          title={current.title}
          position={`시험 ${total - queue.length + 1} / ${total}`}
          step={results[current.title]?.steps.at(-1)}
          pace={pace}
          onPace={changePace}
          onNext={pacer.next}
          onStop={() => pacer.stop()}
        />
      )}
      <table className="db-spec-table db-checks">
        <thead><tr><th>시험</th><th>한 일과 확인한 결과</th><th>실행</th></tr></thead>
        <tbody>
          {feature.checks.map((check) => (
            <tr key={check.title}>
              <td><strong>{check.title}</strong><p>{check.steps}</p></td>
              <td><ResultView result={results[check.title]} isWaiting={queue.includes(check)} /></td>
              <td><Button size="xs" variant="outline" disabled={isBusy} onClick={() => start([check])} aria-label={`${check.title} 실행`}>실행</Button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ResultView({ result, isWaiting }: { result: Result | undefined; isWaiting: boolean }) {
  if (!result) return isWaiting ? '차례를 기다리는 중' : '아직 실행하지 않음';
  return (
    <>
      <ol className="db-steps">
        {result.steps.map((step, i) => (
          <li key={i} data-kind={step.kind} data-fail={(step.kind === 'check' && !step.pass) || undefined}>
            {step.kind === 'do' ? step.text : (
              <>
                <Badge variant={step.pass ? 'success' : 'danger'}>{step.pass ? '통과' : '실패'}</Badge> {step.text}
                <p>실제: {step.actual || '(비어 있음)'}</p>
              </>
            )}
          </li>
        ))}
      </ol>
      {result.state === 'running' && '실행 중…'}
      {result.state === 'stopped' && '그만두었습니다'}
      {result.error && <p role="alert">{result.error}</p>}
    </>
  );
}
