import { callApi, type BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useState } from 'react';
import { createMemorySink, createTelemetry } from '../../src/index';
import { summarizeAgentRun, type AgentRunSummary } from '../../src/agent';
import { LiveTraces } from '../demo';

const ms = (value: number | null) => (value === null ? '재지 않음' : `${Math.round(value)}ms`);

function Harness({ log }: { log: (message: string) => void }) {
  const { memory, telemetry } = useMemo(() => {
    const memory = createMemorySink();
    return { memory, telemetry: createTelemetry({ service: '화면', sinks: [memory] }) };
  }, []);
  useEffect(() => () => memory.clear(), [memory]);
  const [summary, setSummary] = useState<AgentRunSummary | null>(null);
  const [isRunning, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    try {
      await callApi('/api/harness', 'prepare', {});
      const traceId = await telemetry.measure('chat.send', async (sending) => {
        const refused = telemetry.receive(await callApi('/api/harness', 'run', { carrier: sending.carrier(), approveMs: 80 }));
        log(`agent 본체가 잰 것을 받았습니다. 받지 않은 것 ${refused}개`);
        return sending.traceId;
      });
      setSummary(summarizeAgentRun(memory.getRecords(), traceId));
    } catch (error) {
      log(`실패: ${(error as Error).message}`);
    } finally {
      setRunning(false);
    }
  };
  return (
    <>
      <div className="db-row">
        <Button size="sm" variant="primary" disabled={isRunning} onClick={() => void run()}>에이전트에게 시키기</Button>
        {isRunning && <span role="status">일하는 중…</span>}
      </div>
      {summary && (
        <dl className="tm-figures" data-testid="summary">
          {[
            ['모두', ms(summary.durationMs)],
            ['모델', `${ms(summary.modelMs)} · ${summary.modelCalls}번`],
            ['도구', `${ms(summary.toolMs)} · ${summary.toolCalls}번`],
            ['사람을 기다림', ms(summary.waitingMs)],
            ['토큰', `${summary.tokens.input} → ${summary.tokens.output}`],
            ['평가', summary.evaluations.map(({ name, score }) => `${name} ${score}`).join(', ')],
          ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
      )}
      <LiveTraces memory={memory} />
    </>
  );
}

export default {
  group: '써 보기',
  order: 1,
  title: '하네스 재기',
  badge: 'live',
  exportPath: 'telemetry/agent',
  description: '화면에서 시킨 일을 다른 프로세스의 실제 Google ADK가 합니다. 모델만 정해진 답을 냅니다. ADK가 스스로 잰 것과 우리가 잰 것이 한 흐름으로 보입니다.',
  spec: [
    { name: 'measureAgent', type: '(telemetry) => { agent, model, tool, step }', description: '하네스의 곳곳을 OpenTelemetry GenAI의 이름으로 잰다' },
    { name: 'recordEvaluation', type: '(measurement, { name, score, label, round })', description: '스스로 평가한 결과를 남긴다' },
    { name: 'summarizeAgentRun', type: '(records, traceId) => AgentRunSummary', description: '모델, 도구, 사람을 기다린 시간과 토큰 수' },
    { name: 'installGlobalTracing', type: '(telemetry) => () => void', description: 'ADK처럼 스스로 재는 라이브러리를 잇는다 (telemetry/node)' },
  ],
  render: (log) => <Harness log={log} />,
} satisfies BookPage;
