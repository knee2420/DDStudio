import type { TaskLifecycleState } from '../contract/task';

export interface GraphNodeSpec<Output = unknown> {
  id: string;
  label: string;
  /** 선행 완료되어야 하는 노드 ID 목록 (비어 있으면 즉시 시작) */
  dependsOn?: readonly string[];
  /** 선택적 실행 조건 (선행 결과에 따라 분기) */
  when?: (results: ReadonlyMap<string, unknown>) => boolean;
  run: (context: { results: ReadonlyMap<string, unknown>; signal: AbortSignal }) => Promise<Output>;
}

export interface GraphNodeStatus {
  id: string;
  label: string;
  state: TaskLifecycleState | 'skipped';
  durationMs?: number;
  output?: unknown;
  error?: string;
}

export interface GraphRunResult {
  status: 'done' | 'failed' | 'cancelled';
  nodes: readonly GraphNodeStatus[];
  results: ReadonlyMap<string, unknown>;
}

/** 순차 · 병렬(Fan-out/Fan-in) · 조건 분기 DAG 그래프를 의존성 순서대로 병렬 실행한다 */
export async function runOrchestrationGraph(
  nodes: readonly GraphNodeSpec[],
  options: { signal?: AbortSignal; onStatus?: (nodes: readonly GraphNodeStatus[]) => void } = {},
): Promise<GraphRunResult> {
  const statusMap = new Map<string, GraphNodeStatus>(
    nodes.map((n) => [n.id, { id: n.id, label: n.label, state: 'queued' }]),
  );
  const results = new Map<string, unknown>();
  const completed = new Set<string>();
  const failed = new Set<string>();
  const remaining = new Map(nodes.map((n) => [n.id, n]));
  const emit = () => options.onStatus?.([...statusMap.values()]);
  emit();

  while (remaining.size > 0) {
    if (options.signal?.aborted) {
      for (const id of remaining.keys()) statusMap.get(id)!.state = 'cancelled';
      emit();
      return { status: 'cancelled', nodes: [...statusMap.values()], results };
    }

    const ready = [...remaining.values()].filter((node) => (node.dependsOn ?? []).every((dep) => completed.has(dep)));
    if (ready.length === 0) {
      // 선행 노드가 실패했거나 순환 의존성이 있는 경우
      for (const id of remaining.keys()) {
        const entry = statusMap.get(id)!;
        entry.state = failed.size > 0 ? 'skipped' : 'failed';
        entry.error = failed.size > 0 ? '선행 단계 실패로 건너뜀' : '순환 의존성 또는 존재하지 않는 선행 노드';
      }
      emit();
      return { status: 'failed', nodes: [...statusMap.values()], results };
    }

    await Promise.all(
      ready.map(async (node) => {
        remaining.delete(node.id);
        const entry = statusMap.get(node.id)!;
        if (node.when && !node.when(results)) {
          entry.state = 'skipped';
          completed.add(node.id);
          emit();
          return;
        }
        entry.state = 'running';
        emit();
        const started = Date.now();
        try {
          const out = await node.run({ results, signal: options.signal ?? new AbortController().signal });
          results.set(node.id, out);
          entry.output = out;
          entry.durationMs = Date.now() - started;
          entry.state = options.signal?.aborted ? 'cancelled' : 'done';
          completed.add(node.id);
        } catch (error) {
          entry.durationMs = Date.now() - started;
          entry.error = error instanceof Error ? error.message : String(error);
          entry.state = options.signal?.aborted ? 'cancelled' : 'failed';
          failed.add(node.id);
        }
        emit();
      }),
    );

    if (failed.size > 0) {
      for (const id of remaining.keys()) {
        const entry = statusMap.get(id)!;
        entry.state = 'skipped';
        entry.error = '선행 단계 실패로 중단';
      }
      emit();
      return { status: 'failed', nodes: [...statusMap.values()], results };
    }
  }

  return { status: options.signal?.aborted ? 'cancelled' : 'done', nodes: [...statusMap.values()], results };
}
