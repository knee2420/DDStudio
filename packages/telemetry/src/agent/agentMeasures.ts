import type { Measurement, Measures, MeasureOptions } from '../core/measurement';

/**
 * 하네스의 곳곳을 재는 이름. OpenTelemetry의 GenAI 규약을 따른다(아직 확정 전이라 이름은 이 파일에만 둔다).
 * Google ADK는 같은 이름으로 스스로 잰다. 그것을 쓰는 동안에는 `step`과 `evaluation`만 더하면 된다
 */
export const GEN_AI = {
  operation: 'gen_ai.operation.name',
  agent: 'gen_ai.agent.name',
  agentId: 'gen_ai.agent.id',
  conversation: 'gen_ai.conversation.id',
  provider: 'gen_ai.provider.name',
  model: 'gen_ai.request.model',
  responseModel: 'gen_ai.response.model',
  firstChunk: 'gen_ai.response.time_to_first_chunk',
  finish: 'gen_ai.response.finish_reasons',
  inputTokens: 'gen_ai.usage.input_tokens',
  outputTokens: 'gen_ai.usage.output_tokens',
  cachedTokens: 'gen_ai.usage.cache_read.input_tokens',
  reasoningTokens: 'gen_ai.usage.reasoning.output_tokens',
  tool: 'gen_ai.tool.name',
  toolCall: 'gen_ai.tool.call.id',
  evaluation: 'gen_ai.evaluation.name',
  score: 'gen_ai.evaluation.score.value',
  scoreLabel: 'gen_ai.evaluation.score.label',
  /** 규약에 없는 우리 것 */
  step: 'harness.step',
  round: 'harness.round',
} as const;

/** 하네스가 하는 일의 갈래. 앱은 다른 이름을 더해도 된다 */
export type HarnessStep =
  | 'context' // 모델에게 줄 것 모으기
  | 'rules' // 규칙과 스킬 읽기
  | 'plan'
  | 'retrieval' // 자료 찾기
  | 'approval' // 사람의 답 기다리기
  | 'queue' // 차례 기다리기
  | 'evaluation' // 결과 평가하기
  | 'compaction' // 오래된 대화 줄이기
  | 'checkpoint'
  | (string & {});

export interface TokenUsage {
  /** 캐시에서 읽은 것까지 모두 */
  input?: number;
  output?: number;
  cached?: number;
  reasoning?: number;
}

/** 모델 한 번 부르기 */
export interface ModelMeasurement extends Measurement {
  usage(tokens: TokenUsage): void;
  /** 첫 글자가 왔다. 처음 부른 것만 남는다 */
  firstChunk(): void;
  finish(reason: string, responseModel?: string): void;
}

type Place = Pick<MeasureOptions, 'parent'> & { attributes?: MeasureOptions['attributes'] };

export interface AgentMeasures {
  /** 에이전트나 보조 에이전트가 맡은 일 하나 */
  agent<T>(who: Place & { name: string; id?: string; conversationId?: string }, work: (measurement: Measurement) => T): T;
  model<T>(call: Place & { provider: string; model: string }, work: (measurement: ModelMeasurement) => T): T;
  tool<T>(call: Place & { name: string; callId?: string }, work: (measurement: Measurement) => T): T;
  /** 모델과 도구가 아닌 하네스의 일 */
  step<T>(step: HarnessStep, options: Place, work: (measurement: Measurement) => T): T;
  step<T>(step: HarnessStep, work: (measurement: Measurement) => T): T;
}

export function measureAgent(measures: Measures): AgentMeasures {
  return {
    agent: ({ name, id, conversationId, attributes, parent }, work) =>
      measures.measure(`invoke_agent ${name}`, { parent, attributes: { ...attributes, [GEN_AI.operation]: 'invoke_agent', [GEN_AI.agent]: name, [GEN_AI.agentId]: id, [GEN_AI.conversation]: conversationId } }, work),
    model: ({ provider, model, attributes, parent }, work) =>
      measures.measure(`chat ${model}`, { parent, attributes: { ...attributes, [GEN_AI.operation]: 'chat', [GEN_AI.provider]: provider, [GEN_AI.model]: model } }, (measurement) => work(asModel(measurement))),
    tool: ({ name, callId, attributes, parent }, work) => measures.measure(`execute_tool ${name}`, { parent, attributes: { ...attributes, [GEN_AI.operation]: 'execute_tool', [GEN_AI.tool]: name, [GEN_AI.toolCall]: callId } }, work),
    step<T>(step: HarnessStep, second: Place | ((measurement: Measurement) => T), third?: (measurement: Measurement) => T): T {
      const [{ attributes, parent }, work] = typeof second === 'function' ? [{} as Place, second] : [second, third!];
      return measures.measure(`harness.${step}`, { parent, attributes: { ...attributes, [GEN_AI.step]: step } }, work);
    },
  };
}

function asModel(measurement: Measurement): ModelMeasurement {
  const startedAt = performance.now();
  let hasFirst = false;
  return Object.assign(measurement, {
    usage: ({ input, output, cached, reasoning }: TokenUsage) => measurement.set({ [GEN_AI.inputTokens]: input, [GEN_AI.outputTokens]: output, [GEN_AI.cachedTokens]: cached, [GEN_AI.reasoningTokens]: reasoning }),
    firstChunk() {
      if (hasFirst) return;
      hasFirst = true;
      // 규약의 단위는 초다
      measurement.set({ [GEN_AI.firstChunk]: (performance.now() - startedAt) / 1000 });
    },
    finish: (reason: string, responseModel?: string) => measurement.set({ [GEN_AI.finish]: [reason], [GEN_AI.responseModel]: responseModel }),
  });
}

/** 평가 결과를 지금 재고 있는 것에 남긴다. 몇 번째 도는 중인지도 함께 */
export function recordEvaluation(measurement: Measurement, { name, score, label, round }: { name: string; score?: number; label?: string; round?: number }): void {
  measurement.event('gen_ai.evaluation.result', { [GEN_AI.evaluation]: name, [GEN_AI.score]: score, [GEN_AI.scoreLabel]: label, [GEN_AI.round]: round });
}
