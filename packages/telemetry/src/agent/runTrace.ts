/**
 * 에이전트 실행 1건의 재현 가능한 추적 기록 (`agent-core/react/trace.py` 대응).
 * - `trace.jsonl`: 사건 순서대로 한 줄씩 (`loop_start` · `llm_request` · `llm_response` · `tool_call` · `tool_result` · `loop_end`)
 * - `steps/NN_prompt.txt`, `steps/NN_response.json`, `steps/NN_observation.json`
 * - `summary.json`: 최종 실행 요약
 * 브라우저와 Node 모두에서 동작하도록 순수 메모리 + 선택적 파일/콜백 싱크로 설계한다.
 */

export interface RunTraceRow {
  readonly seq: number;
  readonly ts: string;
  readonly elapsedSec: number;
  readonly runId: string;
  readonly step: number | null;
  readonly kind: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface RunTraceSink {
  onEvent?(row: RunTraceRow): void;
  onFileWrite?(relativePath: string, content: string): void;
}

export interface RunTrace {
  readonly runId: string;
  setStep(step: number | null): void;
  event(kind: string, data?: Record<string, unknown>, stepOverride?: number | null): RunTraceRow;
  writeStepFile(step: number, suffix: string, content: unknown): string;
  writeJson(name: string, content: unknown): string;
  events(): readonly RunTraceRow[];
  files(): Readonly<Record<string, string>>;
  toJsonl(): string;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function serializeContent(content: unknown): string {
  return typeof content === 'string' ? content : JSON.stringify(content, null, 2);
}

export function createRunTrace(runId: string, sink?: RunTraceSink): RunTrace {
  const rows: RunTraceRow[] = [];
  const fileMap: Record<string, string> = {};
  const startedAt = Date.now();
  let seq = 0;
  let currentStep: number | null = null;

  const toJsonl = () => rows.map((r) => JSON.stringify({ seq: r.seq, ts: r.ts, elapsed_s: r.elapsedSec, run_id: r.runId, step: r.step, kind: r.kind, ...r.data })).join('\n');

  const syncTraceFile = () => {
    fileMap['trace.jsonl'] = toJsonl();
  };

  return {
    runId,

    setStep(step) {
      currentStep = step;
    },

    event(kind, data = {}, stepOverride) {
      seq += 1;
      const step = stepOverride !== undefined ? stepOverride : currentStep;
      const row: RunTraceRow = {
        seq,
        ts: new Date().toISOString(),
        elapsedSec: Math.round(((Date.now() - startedAt) / 1000) * 1000) / 1000,
        runId,
        step,
        kind,
        data: { ...data },
      };
      rows.push(row);
      syncTraceFile();
      sink?.onEvent?.(row);
      return row;
    },

    writeStepFile(step, suffix, content) {
      const relPath = `steps/${pad2(step)}_${suffix}`;
      const text = serializeContent(content);
      fileMap[relPath] = text;
      sink?.onFileWrite?.(relPath, text);
      return relPath;
    },

    writeJson(name, content) {
      const text = serializeContent(content);
      fileMap[name] = text;
      sink?.onFileWrite?.(name, text);
      return name;
    },

    events: () => rows,
    files: () => ({ ...fileMap }),
    toJsonl,
  };
}
