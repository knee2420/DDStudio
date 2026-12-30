import type { ReActLoopConfig, ReActLoopResult, ReActStepRecord } from '../contract/run';
import type { StructuredLlmHarness } from '../core/fallbackRouter';

/**
 * 무상태 구조화 JSON(`thought / action / args`) ReAct 루프 (`agent-core/react/loop.py` 대응).
 * - 매 턴 전체 프롬프트를 재구성해 `steps/NN_prompt.txt` 하나로 완전 재현 가능
 * - 최근 `fullHistorySteps` 턴은 관찰 전문, 그 이전은 축약 기록으로 컨텍스트를 절약
 * - `terminal: true` 도구(예: `finish`)가 실행되면 즉시 종료
 */

export interface ReActToolOutcome {
  readonly ok: boolean;
  readonly observation: Readonly<Record<string, unknown>>;
  readonly terminal?: boolean;
  readonly artifacts?: readonly string[];
}

export interface ReActToolSpec {
  readonly name: string;
  readonly description: string;
  readonly terminal?: boolean;
  run(args: Readonly<Record<string, unknown>>): Promise<ReActToolOutcome> | ReActToolOutcome;
}

export interface ReActTraceWriter {
  setStep(step: number | null): void;
  event(kind: string, data?: Record<string, unknown>): void;
  writeStepFile(step: number, suffix: string, content: unknown): string;
  writeJson(name: string, content: unknown): string;
}

/** 한 턴의 프롬프트를 지을 재료. 말은 앱이 정한다 */
export interface ReActTurn {
  readonly task: string;
  readonly tools: readonly Pick<ReActToolSpec, 'name' | 'description' | 'terminal'>[];
  /** 길이에 맞게 자른 스킬 본문. 없으면 빈 글 */
  readonly skill: string;
  /** 지금까지의 생각, 도구, 관찰. 첫 턴이면 빈 글 */
  readonly history: string;
  readonly step: number;
  readonly maxSteps: number;
  readonly remainingSeconds: number;
}

export interface RunReActLoopInput {
  readonly task: string;
  /** 답은 JSON `{ thought, action, args }` 하나여야 한다. 그렇게 답하도록 부탁하는 글을 짓는다 */
  readonly writePrompt: (turn: ReActTurn) => string;
  readonly harness: StructuredLlmHarness;
  readonly tools: readonly ReActToolSpec[];
  readonly skillPrompt?: string;
  readonly trace?: ReActTraceWriter;
  readonly config?: ReActLoopConfig;
  readonly signal?: AbortSignal;
  readonly onStep?: (record: ReActStepRecord, terminal: boolean) => void;
}

export function compactJson(value: unknown, maxChars = 800): string {
  const raw = JSON.stringify(value);
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, maxChars - 1)}…`;
}

function buildHistoryText(
  steps: readonly ReActStepRecord[],
  fullHistorySteps: number,
  observationChars: number,
  oldObservationChars: number,
): string {
  const cut = steps.length - fullHistorySteps;
  const lines: string[] = [];
  for (let i = 0; i < steps.length; i += 1) {
    const rec = steps[i]!;
    const limit = i >= cut ? observationChars : oldObservationChars;
    lines.push(
      `### step ${rec.step}`,
      `thought: ${rec.thought}`,
      `action: ${rec.action} args=${compactJson(rec.args, 600)}`,
      `observation(${rec.ok ? 'ok' : 'error'}): ${compactJson(rec.observation, limit)}`,
    );
  }
  return lines.join('\n');
}

export async function runReActLoop(input: RunReActLoopInput): Promise<ReActLoopResult> {
  const maxSteps = input.config?.maxSteps ?? 10;
  const maxSeconds = input.config?.maxSeconds ?? 600;
  const maxFailures = input.config?.maxConsecutiveLlmFailures ?? 3;
  const fullHistorySteps = input.config?.fullHistorySteps ?? 4;
  const observationChars = input.config?.observationChars ?? 3500;
  const oldObservationChars = input.config?.oldObservationChars ?? 400;
  const skillChars = input.config?.skillChars ?? 14000;

  const toolMap = new Map(input.tools.map((t) => [t.name, t]));
  const toolNames = input.tools.map((t) => t.name);
  const trimmedSkill = input.skillPrompt
    ? input.skillPrompt.length > skillChars
      ? `${input.skillPrompt.slice(0, skillChars)}…`
      : input.skillPrompt
    : '';

  const actionSchema = {
    type: 'object',
    properties: {
      thought: { type: 'string' },
      action: { type: 'string', enum: toolNames },
      args: { type: 'object' },
    },
    required: ['thought', 'action', 'args'],
  };

  const startedAt = Date.now();
  const steps: ReActStepRecord[] = [];
  let status: ReActLoopResult['status'] = 'max_steps';
  let finalObs: Readonly<Record<string, unknown>> | null = null;
  let llmCalls = 0;
  let totalTokens = 0;
  let consecutiveFailures = 0;
  let step = 1;

  input.trace?.event('loop_start', {
    harness: input.harness.name,
    provider: input.harness.provider,
    model: input.harness.model,
    tools: toolNames,
    maxSteps,
  });

  while (step <= maxSteps) {
    if (input.signal?.aborted) {
      status = 'cancelled';
      break;
    }
    const elapsedSec = (Date.now() - startedAt) / 1000;
    const remainingSec = maxSeconds - elapsedSec;
    if (remainingSec <= 0) {
      status = 'timeout';
      break;
    }

    input.trace?.setStep(step);
    const prompt = input.writePrompt({
      task: input.task,
      tools: input.tools,
      skill: trimmedSkill,
      history: buildHistoryText(steps, fullHistorySteps, observationChars, oldObservationChars),
      step,
      maxSteps,
      remainingSeconds: Math.max(1, Math.floor(remainingSec)),
    });

    const promptFile = input.trace?.writeStepFile(step, 'prompt.txt', prompt);
    input.trace?.event('llm_request', { step, promptChars: prompt.length, promptFile });

    const llm = await input.harness.runStructured({
      prompt,
      jsonSchema: actionSchema,
      timeoutSeconds: Math.min(180, Math.max(15, Math.floor(remainingSec))),
      signal: input.signal,
    });
    llmCalls += 1;
    totalTokens += llm.totalTokens ?? (llm.inputTokens ?? 0) + (llm.outputTokens ?? 0);

    if (input.signal?.aborted) {
      status = 'cancelled';
      break;
    }

    const decision = llm.structuredOutput ?? {};
    input.trace?.writeStepFile(step, 'response.json', {
      status: llm.status,
      provider: llm.provider,
      model: llm.model,
      error: llm.error,
      durationSeconds: llm.durationSeconds,
      tokens: { input: llm.inputTokens ?? 0, output: llm.outputTokens ?? 0, total: llm.totalTokens ?? 0 },
      structuredOutput: decision,
      telemetry: llm.telemetry,
    });
    input.trace?.event('llm_response', {
      step,
      status: llm.status,
      provider: llm.provider,
      model: llm.model,
      action: decision.action,
      thought: decision.thought,
      error: llm.error,
    });

    if (!llm.ok || typeof decision.action !== 'string' || !decision.action) {
      consecutiveFailures += 1;
      if (consecutiveFailures >= maxFailures) {
        status = 'llm_failed';
        break;
      }
      continue;
    }
    consecutiveFailures = 0;

    const action = decision.action;
    const args = decision.args && typeof decision.args === 'object' ? (decision.args as Record<string, unknown>) : {};
    const thought = typeof decision.thought === 'string' ? decision.thought : '';

    input.trace?.event('tool_call', { step, tool: action, args });
    const t0 = Date.now();
    const spec = toolMap.get(action);
    let outcome: ReActToolOutcome;
    if (!spec) {
      outcome = { ok: false, observation: { error: `알 수 없는 도구: ${action}` } };
    } else {
      try {
        outcome = await spec.run(args);
      } catch (err) {
        outcome = { ok: false, observation: { error: err instanceof Error ? err.message : String(err) } };
      }
    }
    const durationMs = Date.now() - t0;
    const obsFile = input.trace?.writeStepFile(step, 'observation.json', outcome.observation);
    input.trace?.event('tool_result', {
      step,
      tool: action,
      ok: outcome.ok,
      durationMs,
      observationFile: obsFile,
      artifacts: outcome.artifacts,
    });

    const record: ReActStepRecord = { step, thought, action, args, ok: outcome.ok, observation: outcome.observation, durationMs };
    steps.push(record);
    const isTerminal = Boolean(outcome.terminal || spec?.terminal);
    input.onStep?.(record, isTerminal);

    if (isTerminal) {
      status = 'finished';
      finalObs = outcome.observation;
      break;
    }
    step += 1;
  }

  const durationSeconds = Math.round(((Date.now() - startedAt) / 1000) * 100) / 100;
  const result: ReActLoopResult = { status, steps, final: finalObs, llmCalls, totalTokens, durationSeconds };
  input.trace?.event('loop_end', { status, steps: steps.length, llmCalls, totalTokens, durationSeconds });
  input.trace?.writeJson('summary.json', result);
  input.trace?.setStep(null);
  return result;
}
