import type { AgentUiEvent } from 'agent-ui';
import { Tabs } from 'design-kit/core/layout/tabs';
import { useMemo, useSyncExternalStore } from 'react';
import {
  createMemorySink,
  createTelemetry,
  summarize,
  type MemorySink,
  type Telemetry,
} from 'telemetry';
import { measureAgent, summarizeAgentRun, type AgentMeasures, type AgentRunSummary } from 'telemetry/agent';
import { SummaryTable, TraceView } from 'telemetry/react';
import type { AgentEvent } from '../src/index';

export interface StudioTelemetry {
  memory: MemorySink;
  telemetry: Telemetry;
  agent: AgentMeasures;
  clear(): void;
}

export function createStudioTelemetry(service = 'agent-runtime'): StudioTelemetry {
  const memory = createMemorySink();
  const telemetry = createTelemetry({ service, sinks: [memory] });
  const agent = measureAgent(telemetry);
  return {
    memory,
    telemetry,
    agent,
    clear: () => memory.clear(),
  };
}

/** agent-runtime 이벤트를 agent-ui의 AgentUiEvent 스트림으로 1:1 변환한다 */
export function toAgentUiEvent(event: AgentEvent): AgentUiEvent | null {
  switch (event.type) {
    case 'text':
      return { type: 'text', delta: event.delta };
    case 'thought':
      return { type: 'reasoning', delta: event.delta };
    case 'tool_call':
      return { type: 'tool_call', callId: event.callId, name: event.name, input: event.input };
    case 'tool_result':
      return { type: 'tool_result', callId: event.callId, name: event.name, result: event.result };
    case 'interaction':
      return { type: 'tool_call', callId: event.requestId, name: `interaction.${event.kind}`, input: event.payload };
    case 'interaction_result':
      return { type: 'tool_result', callId: event.requestId, name: `interaction.${event.kind}`, result: { ok: true, output: event.response } };
    case 'done':
      return { type: 'done' };
    case 'error':
      return { type: 'error', code: event.code, message: event.message };
    default:
      return null;
  }
}

const fmtMs = (value: number | null) => (value === null ? '-' : `${Math.round(value)}ms`);

/** telemetry/react의 TraceView + SummaryTable + AgentRunSummary를 한 패널에 렌더링한다 */
export function StudioTelemetryPanel({ memory, lastTraceId }: { memory: MemorySink; lastTraceId?: string | null }) {
  const records = useSyncExternalStore(memory.subscribe, memory.getRecords);
  const summaryRows = useMemo(() => summarize(records), [records]);
  const agentSummary: AgentRunSummary | null = useMemo(
    () => (lastTraceId ? summarizeAgentRun(records, lastTraceId) : null),
    [records, lastTraceId],
  );

  return (
    <div className="ar-stack">
      {agentSummary && (
        <dl className="ar-metrics">
          <div><dt>총 실행 시간</dt><dd>{fmtMs(agentSummary.durationMs)}</dd></div>
          <div><dt>모델 호출</dt><dd>{fmtMs(agentSummary.modelMs)} · {agentSummary.modelCalls}회</dd></div>
          <div><dt>도구 호출</dt><dd>{fmtMs(agentSummary.toolMs)} · {agentSummary.toolCalls}회</dd></div>
          <div><dt>사람 승인/응답 대기</dt><dd>{fmtMs(agentSummary.waitingMs)}</dd></div>
          <div><dt>누적 토큰</dt><dd>{agentSummary.tokens.input} → {agentSummary.tokens.output}</dd></div>
        </dl>
      )}
      <Tabs.Root defaultValue="waterfall">
        <Tabs.List variant="pill">
          <Tabs.Tab value="waterfall">TraceView Waterfall ({records.length}건)</Tabs.Tab>
          <Tabs.Tab value="summary">SummaryTable ({summaryRows.length}구간)</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="waterfall">
          <div className="ar-trace-stage">
            <TraceView records={records} />
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="summary">
          <SummaryTable rows={summaryRows} />
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}
