import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createConversationList } from '../src/index';
import { AgentThread, AgentUiProvider, type AgentUiProviderProps, type ComposerProps } from '../src/react';
import './dev.css';
import { createFakeConversation } from './fakeAgent';
import { Tester, type Check, type DemoHandle, type Expectation } from './tester';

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

function createDemo(feature: Feature, delayMs: number): DemoHandle {
  const runs: DemoHandle['runs'] = [];
  const make = () => createFakeConversation({ delayMs, onRun: (prompt, context) => void runs.push({ prompt, context }) });
  let n = 0;
  const list = feature.multiple ? createConversationList({ load: make, createId: () => `chat-${(n += 1)}` }) : null;
  const single = make();
  const demo: DemoHandle = { list, runs, conversation: () => (list ? list.current() : single) };
  feature.prepare?.(demo);
  return demo;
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

type Result = { checks: Expectation[]; error?: string };

function Feature({ feature, log }: { feature: Feature; log: (message: string) => void }) {
  const [round, setRound] = useState(0);
  // 시험은 빨리, 직접 해 볼 때는 글이 들어오는 모습이 보이게 천천히 돌린다
  const [fast, setFast] = useState(false);
  const demo = useMemo(() => createDemo(feature, fast ? 8 : 40), [feature, fast, round]);
  const box = useRef<HTMLDivElement>(null);
  const [queue, setQueue] = useState<Check[]>([]);
  const [results, setResults] = useState<Record<string, Result>>({});

  const start = (checks: Check[]) => {
    setResults((prev) => Object.fromEntries(Object.entries(prev).filter(([title]) => !checks.some((c) => c.title === title))));
    setQueue(checks);
    setFast(true);
    setRound((n) => n + 1);
  };
  // 시험마다 데모를 새로 켜서 앞 시험의 흔적이 남지 않게 한다
  useEffect(() => {
    const check = queue[0];
    if (!check) return;
    let stopped = false;
    void (async () => {
      const tester = new Tester(box.current!, demo);
      let error: string | undefined;
      try {
        await check.run(tester);
      } catch (e) {
        error = (e as Error).message;
      }
      if (stopped) return;
      const pass = !error && tester.results.every((r) => r.pass);
      log(`${pass ? '통과' : '실패'}: ${check.title}`);
      setResults((prev) => ({ ...prev, [check.title]: { checks: tester.results, error } }));
      const rest = queue.slice(1);
      setQueue(rest);
      setFast(rest.length > 0);
      setRound((n) => n + 1);
    })();
    return () => void (stopped = true);
  }, [round]);
  useEffect(() => () => demo.list ? demo.list.getState().items.forEach((item) => demo.list!.remove(item.id)) : demo.conversation().cancel(), [demo]);

  const passed = (r: Result) => !r.error && r.checks.every((c) => c.pass);
  const done = Object.values(results);
  const failed = done.filter((r) => !passed(r)).length;
  return (
    <>
      <table className="db-spec-table ad-table">
        <tbody>
          {[
            ['하는 일', feature.does],
            ['못 하는 일', feature.cannot],
            ['우리가 부르는 이름', feature.ours],
            ['원래 이름', `@assistant-ui/react 0.15.45 — ${feature.original}`],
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
      <div ref={box} className="agent-demo" data-columns={feature.view ? undefined : 1} data-testid="demo" key={`${feature.title}-${round}-${fast}`}>
        <Demo feature={feature} demo={demo} log={log} />
      </div>

      <div className="db-row">
        <Button size="sm" variant="primary" disabled={queue.length > 0} onClick={() => start(feature.checks)}>시험 모두 실행</Button>
        <Badge variant={failed ? 'danger' : done.length === feature.checks.length ? 'success' : 'neutral'} data-testid="summary">
          {feature.checks.length}개 중 통과 {done.length - failed} · 실패 {failed}
        </Badge>
      </div>
      <table className="db-spec-table ad-table">
        <thead><tr><th>시험</th><th>기대한 결과와 실제 결과</th><th>실행</th></tr></thead>
        <tbody>
          {feature.checks.map((check) => {
            const result = results[check.title];
            return (
              <tr key={check.title}>
                <td><strong>{check.title}</strong><p>{check.steps}</p></td>
                <td>
                  {!result && (queue[0] === check ? '실행 중…' : '아직 실행하지 않음')}
                  {result?.checks.map((c) => (
                    <div key={c.expected}>
                      <Badge variant={c.pass ? 'success' : 'danger'}>{c.pass ? '통과' : '실패'}</Badge> {c.expected}
                      <p>실제: {c.actual || '(비어 있음)'}</p>
                    </div>
                  ))}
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
