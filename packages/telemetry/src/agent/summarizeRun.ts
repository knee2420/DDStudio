import type { SpanRecord, TelemetryRecord } from '../contract/records';
import { coveredMs } from '../core/stats';
import { GEN_AI } from './agentMeasures';

export interface AgentRunSummary {
  traceId: string;
  durationMs: number;
  /** 겹쳐서 돈 시간은 한 번만 센다. 모델이 시킨 도구의 시간은 뺀다 */
  modelMs: number;
  toolMs: number;
  /** 사람의 답을 기다린 시간 */
  waitingMs: number;
  modelCalls: number;
  toolCalls: number;
  failedTools: number;
  agents: string[];
  tokens: { input: number; output: number; cached: number; reasoning: number };
  /** 첫 모델 호출이 첫 글자를 내기까지. 재지 않았으면 null */
  firstChunkMs: number | null;
  evaluations: { name: string; score: number | null; label: string | null; round: number | null }[];
}

/** 모델을 부르는 일의 이름. agent의 토큰 수는 이것들을 더한 것이라 함께 세지 않는다 */
const MODEL_CALLS = new Set(['chat', 'generate_content', 'text_completion']);
const operation = (span: SpanRecord) => span.attributes[GEN_AI.operation];
const number = (value: unknown) => (typeof value === 'number' ? value : null);

/** ADK의 모델 span은 그 답이 시킨 도구가 끝날 때까지 열려 있다. 같은 에이전트의 도구가 시작한 때에서 자른다 */
function withoutTools(model: SpanRecord, tools: readonly SpanRecord[]): SpanRecord {
  const end = model.at + model.durationMs;
  const first = tools.find((tool) => tool.parentId === model.parentId && tool.at > model.at && tool.at < end);
  return first ? { ...model, durationMs: first.at - model.at } : model;
}

/** 에이전트의 일 하나를 한눈에. ADK가 잰 것과 `measureAgent`로 잰 것을 가리지 않는다 */
export function summarizeAgentRun(records: readonly TelemetryRecord[], traceId: string): AgentRunSummary {
  const spans = records.filter((record): record is SpanRecord => record.kind === 'span' && record.traceId === traceId).sort((a, b) => a.at - b.at);
  const models = spans.filter((span) => MODEL_CALLS.has(String(operation(span))));
  const tools = spans.filter((span) => operation(span) === 'execute_tool');
  const sum = (key: string) => models.reduce((total, span) => total + (number(span.attributes[key]) ?? 0), 0);
  const first = models.map((span) => number(span.attributes[GEN_AI.firstChunk])).find((seconds) => seconds !== null);
  const from = spans[0]?.at ?? 0;
  return {
    traceId,
    durationMs: spans.reduce((end, span) => Math.max(end, span.at + span.durationMs), from) - from,
    modelMs: coveredMs(models.map((model) => withoutTools(model, tools))),
    toolMs: coveredMs(tools),
    waitingMs: coveredMs(spans.filter((span) => span.attributes[GEN_AI.step] === 'approval')),
    modelCalls: models.length,
    toolCalls: tools.length,
    failedTools: tools.filter((span) => span.status === 'error').length,
    agents: [...new Set(spans.filter((span) => operation(span) === 'invoke_agent').map((span) => String(span.attributes[GEN_AI.agent])))],
    tokens: { input: sum(GEN_AI.inputTokens), output: sum(GEN_AI.outputTokens), cached: sum(GEN_AI.cachedTokens), reasoning: sum(GEN_AI.reasoningTokens) },
    firstChunkMs: first == null ? null : first * 1000,
    evaluations: spans.flatMap((span) =>
      span.events
        .filter((event) => event.name === 'gen_ai.evaluation.result')
        .map(({ attributes }) => ({ name: String(attributes[GEN_AI.evaluation]), score: number(attributes[GEN_AI.score]), label: typeof attributes[GEN_AI.scoreLabel] === 'string' ? (attributes[GEN_AI.scoreLabel] as string) : null, round: number(attributes[GEN_AI.round]) })),
    ),
  };
}
