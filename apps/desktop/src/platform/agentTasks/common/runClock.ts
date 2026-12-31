import type { TaskId } from 'contracts';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 겹치면 앞의 것으로 센다. 도구 안에서 사람을 기다린 시간은 도구가 아니라 사람의 것이다 */
const ORDER = ['asking', 'tool', 'connect', 'model'] as const;
export type BusyKind = (typeof ORDER)[number];
export interface Busy {
  kind: BusyKind;
  from: number;
  to: number;
}
export interface TimeSplit {
  ms: Readonly<Record<BusyKind | 'idle', number>>;
  /** 아무도 일하지 않은 틈. 무엇과 무엇의 사이였는지 */
  gaps: readonly { after: BusyKind | 'start'; before: BusyKind | 'end'; ms: number }[];
}

/** 처음부터 끝까지를 누가 썼는지 겹치지 않게 나눈다. 모두 더하면 걸린 시간이다 */
export function splitTime(busy: readonly Busy[], from: number, to: number): TimeSplit {
  const own = busy.map((each) => ({ ...each, from: Math.max(from, each.from), to: Math.min(to, each.to) })).filter((each) => each.to > each.from);
  const edges = [...new Set([from, to, ...own.flatMap((each) => [each.from, each.to])])].sort((a, b) => a - b);
  const ms = { asking: 0, tool: 0, connect: 0, model: 0, idle: 0 };
  const parts: { kind: BusyKind | 'idle'; ms: number }[] = [];
  for (const [index, start] of edges.slice(0, -1).entries()) {
    const end = edges[index + 1]!;
    const live = new Set(own.filter((each) => each.from <= start && each.to >= end).map((each) => each.kind));
    const kind = ORDER.find((each) => live.has(each)) ?? 'idle';
    ms[kind] += end - start;
    parts.push({ kind, ms: end - start });
  }
  // 틈은 일로 둘러싸여 있으므로 앞뒤가 틈일 수는 없다
  const gaps = parts.flatMap((part, index) => (part.kind === 'idle' ? [{ after: (parts[index - 1]?.kind ?? 'start') as BusyKind | 'start', before: (parts[index + 1]?.kind ?? 'end') as BusyKind | 'end', ms: part.ms }] : []));
  return { ms, gaps };
}

export const IRunClock = createServiceIdentifier<IRunClock>('runClock');
/** 맡긴 일 하나의 시간을 모델, 도구, 사람이 얼마씩 썼는지 모은다. 재고 있을 때만 쓴다 */
export interface IRunClock {
  begin(taskId: TaskId): void;
  /** 시작하지 않았거나 끝난 일이면 버린다 */
  add(taskId: TaskId, busy: Busy): void;
  end(taskId: TaskId): TimeSplit | null;
}
class RunClock implements IRunClock {
  private readonly runs = new Map<TaskId, { from: number; busy: Busy[] }>();
  begin(taskId: TaskId): void {
    this.runs.set(taskId, { from: Date.now(), busy: [] });
  }
  add(taskId: TaskId, busy: Busy): void {
    this.runs.get(taskId)?.busy.push(busy);
  }
  end(taskId: TaskId): TimeSplit | null {
    const run = this.runs.get(taskId);
    this.runs.delete(taskId);
    return run ? splitTime(run.busy, run.from, Date.now()) : null;
  }
}
registerSingleton(IRunClock, RunClock, []);
