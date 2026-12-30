import type { IncidentCategory } from './records';

/** 이만하면 알린다 */
export interface Budget {
  readonly category: IncidentCategory;
  readonly warn: number;
  readonly critical: number;
  /** 모은 값이면 무엇을 견줄지. 기본은 `value`(p95) */
  readonly stat?: 'p95' | 'max';
  /** 이만큼 이어서 넘어야 알린다. 기본 1 */
  readonly consecutive?: number;
}

/**
 * 남기는 이름 하나의 뜻. 한 이름에는 한 가지 모양만 남긴다.
 * 이름을 더할 때 여기에 한 줄을 더하면 예산 검사와 전후 비교가 함께 따라온다
 */
export interface Signal {
  /** 끝의 `*`는 그 앞이 같은 것 모두 */
  readonly name: string;
  readonly kind: 'metric' | 'span';
  /** point 한때의 값이나 일 하나 · window 여러 값을 모은 것 · count 동안의 횟수 */
  readonly shape: 'point' | 'window' | 'count';
  readonly what: string;
  /** 어느 쪽이 나쁜지. 기본 high */
  readonly worse?: 'high' | 'low';
  /** 이 값이 다르면 따로 센다. 예: 화면의 영역, 프로세스 */
  readonly per?: readonly string[];
  readonly budget?: Budget;
}

/** 이 패키지가 스스로 남기는 이름. 앱은 제 것을 더해 쓴다 */
export const BASE_SIGNALS: readonly Signal[] = [
  { name: 'web.long_task', kind: 'metric', shape: 'point', what: '화면을 붙잡은 일 하나', budget: { category: 'frame', warn: 100, critical: 250 } },
  { name: 'web.FCP', kind: 'metric', shape: 'point', what: '처음 무언가 보일 때까지' },
  { name: 'web.LCP', kind: 'metric', shape: 'point', what: '가장 큰 것이 보일 때까지' },
  { name: 'web.CLS', kind: 'metric', shape: 'point', what: '화면이 밀린 정도' },
  { name: 'web.INP', kind: 'metric', shape: 'point', what: '누른 뒤 반응할 때까지' },
  { name: 'render.fps', kind: 'metric', shape: 'point', worse: 'low', what: '쓰는 동안 1초에 그린 횟수', budget: { category: 'frame', warn: 45, critical: 30, consecutive: 2 } },
  { name: 'render.frame_ms', kind: 'metric', shape: 'window', what: '쓰는 동안 그리는 간격', budget: { category: 'frame', warn: 34, critical: 50, consecutive: 2 } },
  { name: 'render.heap_mb', kind: 'metric', shape: 'point', what: '화면의 JS 메모리' },
  { name: 'render.dom_nodes', kind: 'metric', shape: 'point', what: '화면의 요소 개수' },
  { name: 'process.cpu', kind: 'metric', shape: 'point', per: ['process_type', 'pid'], what: '프로세스가 쓴 CPU' },
  { name: 'process.memory', kind: 'metric', shape: 'point', per: ['process_type', 'pid'], what: '프로세스의 메모리', budget: { category: 'memory', warn: 900, critical: 1600, consecutive: 3 } },
  { name: 'process.heap', kind: 'metric', shape: 'point', what: 'Node의 JS 메모리' },
  { name: 'process.loop_delay_max', kind: 'metric', shape: 'point', what: 'Node가 가장 오래 멈춘 시간', budget: { category: 'loop', warn: 80, critical: 250 } },
  { name: 'process.asleep_ms', kind: 'metric', shape: 'point', what: '컴퓨터가 잠들었던 시간. 멈춘 것으로 세지 않는다' },
  { name: 'process.gc_ms', kind: 'metric', shape: 'point', what: '메모리를 치우느라 쓴 시간', budget: { category: 'memory', warn: 40, critical: 120 } },
];

/** 이름으로 뜻을 찾는다. 똑같은 이름이 `*`보다 먼저다 */
export function createSignalLookup(signals: readonly Signal[]): (kind: string, name: string) => Signal | undefined {
  const exact = new Map(signals.map((signal) => [`${signal.kind}:${signal.name}`, signal]));
  const prefixes = signals.filter(({ name }) => name.endsWith('*')).sort((a, b) => b.name.length - a.name.length);
  return (kind, name) => exact.get(`${kind}:${name}`) ?? prefixes.find((signal) => signal.kind === kind && name.startsWith(signal.name.slice(0, -1)));
}
