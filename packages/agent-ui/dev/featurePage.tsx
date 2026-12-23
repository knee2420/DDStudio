import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createConversationList } from '../src/index';
import { AgentThread, AgentUiProvider, type AgentUiProviderProps, type ComposerProps } from '../src/react';
import './dev.css';
import { createFakeConversation } from './fakeAgent';
import { NowBar, PaceButtons } from './NowBar';
import { Pacer, Stopped, type Pace } from './pacer';
import { Tester, type Check, type DemoHandle, type Step } from './tester';

export interface Feature {
  order: number;
  title: string;
  /** 이 쪽의 기능을 한 줄로 */
  does: string;
  cannot: string;
  /** 우리가 부르는 이름 */
  ours: string;
  /** assistant-ui에서의 이름 */
  original: string;
  /** 기본은 @assistant-ui/react */
  packageName?: string;
  /** 직접 해 볼 때 누르면 보내는 글 */
  prompts?: string[];
  /** 여러 대화를 쓰는 쪽 */
  multiple?: boolean;
  /** 데모를 켤 때 미리 해 둘 일 */
  prepare?: (demo: DemoHandle) => void;
  provider?: Omit<AgentUiProviderProps, 'conversation' | 'children'>;
  composer?: ComposerProps;
  /** 기본은 AgentThread 하나 */
  view?: (demo: DemoHandle, composer: ComposerProps) => ReactNode;
  checks: Check[];
}

function createDemo(feature: Feature, pace: Pace): DemoHandle {
  const runs: DemoHandle['runs'] = [];
  const pacer = new Pacer(pace);
  const make = () => createFakeConversation({ delayMs: pacer.delayMs, held: () => pacer.held, onRun: (prompt, context) => void runs.push({ prompt, context }) });
  let n = 0;
  const list = feature.multiple ? createConversationList({ load: make, createId: () => `chat-${(n += 1)}` }) : null;
  const single = make();
  const demo: DemoHandle = { list, runs, pacer, conversation: () => (list ? list.current() : single) };
  feature.prepare?.(demo);
  return demo;
}

/** 쪽을 떠난 뒤에도 가짜 에이전트가 계속 도는 것을 막는다 */
function dispose({ list, conversation, pacer }: DemoHandle) {
  pacer.stop();
  if (list) for (const item of list.getState().items) list.remove(item.id);
  else conversation().cancel();
}

function Demo({ feature, demo, log }: { feature: Feature; demo: DemoHandle; log: (message: string) => void }) {
  const composer = useMemo(
    () => ({ ...feature.composer, commands: feature.composer?.commands?.map((c) => ({ ...c, run: () => (log(`명령: ${c.label}`), c.run()) })) }),
    [feature, log],
  );
  const { onFeedback, ...provider } = feature.provider ?? {};
  return (
    <AgentUiProvider
      conversation={demo.list ?? demo.conversation()}
      onFeedback={onFeedback && ((id, value) => (log(`평가: ${id} ${value}`), onFeedback(id, value)))}
      {...provider}
    >
      {feature.view ? feature.view(demo, composer) : <AgentThread {...composer} />}
    </AgentUiProvider>
  );
}

interface Result {
  steps: Step[];
  state: 'running' | 'done' | 'stopped';
  error?: string;
}
const passed = (r: Result) => !r.error && r.steps.every((step) => step.kind === 'do' || step.pass);

/** 다른 쪽으로 옮겨도 고른 속도를 지킨다 */
let lastPace: Pace = 'slow';

function Feature({ feature, log }: { feature: Feature; log: (message: string) => void }) {
  const [round, setRound] = useState(0);
  const [pace, setPace] = useState(lastPace);
  const demo = useMemo(() => createDemo(feature, lastPace), [feature, round]);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<DemoHandle>(null);
  const [total, setTotal] = useState(0);
  const [queue, setQueue] = useState<Check[]>([]);
  const [results, setResults] = useState<Record<string, Result>>({});
  const current = queue[0];

  const changePace = (next: Pace) => {
    lastPace = next;
    setPace(next);
    demo.pacer.setMode(next);
  };
  const start = (checks: Check[]) => {
    setResults((prev) => Object.fromEntries(Object.entries(prev).filter(([title]) => !checks.some((c) => c.title === title))));
    setTotal(checks.length);
    setQueue(checks);
    setRound((n) => n + 1);
    if (lastPace !== 'fast') box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  // 시험마다 데모를 새로 켜서 앞 시험의 흔적이 남지 않게 한다. 마지막 시험의 화면은 볼 수 있게 남긴다
  useEffect(() => {
    const check = queue[0];
    if (!check) return;
    const { pacer } = demo;
    pacer.testing = true;
    const result: Result = { steps: [], state: 'running' };
    const update = (change: Partial<Result>) => {
      Object.assign(result, change);
      setResults((prev) => ({ ...prev, [check.title]: { ...result } }));
    };
    log(`시험 시작: ${check.title}`);
    update({});
    void (async () => {
      try {
        await check.run(new Tester(box.current!, demo, (step) => {
          update({ steps: [...result.steps, step] });
          log(step.kind === 'do' ? `  할 일: ${step.text}` : `  확인(${step.pass ? '통과' : '실패'}): ${step.text}`);
        }));
        pacer.check();
        update({ state: 'done' });
      } catch (e) {
        if (e instanceof Stopped || pacer.stopped) {
          update({ state: 'stopped' });
          log(`그만둠: ${check.title}`);
          return setQueue([]);
        }
        update({ state: 'done', error: (e as Error).message });
      }
      log(`${passed(result) ? '통과' : '실패'}: ${check.title}`);
      pacer.testing = false;
      const rest = queue.slice(1);
      setQueue(rest);
      if (rest.length > 0) setRound((n) => n + 1);
    })();
  }, [round]);
  // StrictMode는 효과를 한 번 껐다 켜므로, 정말로 떠났는지 확인하고 정리한다
  useEffect(() => {
    shown.current = demo;
    return () => {
      shown.current = null;
      setTimeout(() => {
        if (shown.current !== demo) dispose(demo);
      });
    };
  }, [demo]);

  const done = Object.values(results).filter((r) => r.state === 'done');
  const failed = done.filter((r) => !passed(r)).length;
  return (
    <>
      <table className="db-spec-table ad-table">
        <tbody>
          {[
            ['하는 일', feature.does],
            ['못 하는 일', feature.cannot],
            ['우리가 부르는 이름', feature.ours],
            ['원래 이름', `${feature.packageName ?? '@assistant-ui/react 0.15.45'} — ${feature.original}`],
          ].map(([name, text]) => (
            <tr key={name}><th>{name}</th><td>{text}</td></tr>
          ))}
        </tbody>
      </table>

      <div className="db-row">
        {feature.prompts?.map((prompt) => (
          <Button key={prompt} size="sm" disabled={queue.length > 0} onClick={() => (log(`보냄: ${prompt}`), demo.conversation().submit({ text: prompt }))}>{prompt}</Button>
        ))}
        <Button size="sm" variant="ghost" disabled={queue.length > 0} onClick={() => setRound((n) => n + 1)}>처음부터</Button>
      </div>
      <div ref={box} className="agent-demo" data-columns={feature.view ? undefined : 1} data-testid="demo" key={`${feature.title}-${round}`}>
        <Demo feature={feature} demo={demo} log={log} />
      </div>

      <div className="db-row">
        <Button size="sm" variant="primary" disabled={queue.length > 0} onClick={() => start(feature.checks)}>시험 모두 실행</Button>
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
          onNext={demo.pacer.next}
          onStop={() => demo.pacer.stop()}
        />
      )}
      <table className="db-spec-table ad-table">
        <thead><tr><th>시험</th><th>한 일과 확인한 결과</th><th>실행</th></tr></thead>
        <tbody>
          {feature.checks.map((check) => {
            const result = results[check.title];
            return (
              <tr key={check.title}>
                <td><strong>{check.title}</strong><p>{check.steps}</p></td>
                <td>
                  {!result && (queue.includes(check) ? '차례를 기다리는 중' : '아직 실행하지 않음')}
                  {result && (
                    <ol className="ad-steps">
                      {result.steps.map((step, i) => (
                        <li key={i} data-kind={step.kind}>
                          {step.kind === 'do' ? step.text : (
                            <>
                              <Badge variant={step.pass ? 'success' : 'danger'}>{step.pass ? '통과' : '실패'}</Badge> {step.text}
                              <p>실제: {step.actual || '(비어 있음)'}</p>
                            </>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  {result?.state === 'running' && '실행 중…'}
                  {result?.state === 'stopped' && '그만두었습니다'}
                  {result?.error && <p role="alert">{result.error}</p>}
                </td>
                <td><Button size="xs" variant="outline" disabled={queue.length > 0} onClick={() => start([check])} aria-label={`${check.title} 실행`}>실행</Button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/** 기능 묶음 하나를 소개하고, 직접 써 보고, 시험하는 쪽 */
export function featurePage(feature: Feature): BookPage {
  return {
    group: '기능 묶음',
    order: 10 + feature.order,
    title: feature.title,
    badge: `시험 ${feature.checks.length}`,
    exportPath: 'agent-ui/react',
    description: feature.does,
    render: (log) => <Feature feature={feature} log={log} />,
  };
}
