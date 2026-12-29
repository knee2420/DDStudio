import type { IncidentCategory } from './records';

export interface PerformanceBudget {
  /** 검사할 metric 또는 span 이름. 접두사('*') 허용: 예 'storage.query.*' */
  readonly target: string;
  readonly kind: 'metric' | 'span';
  readonly category: IncidentCategory;
  /** 'gt': 값이 threshold 초과 시 위반, 'lt': 미만 시 위반 (예: FPS) */
  readonly direction: 'gt' | 'lt';
  readonly warn: number;
  readonly critical: number;
  readonly unit: string;
  /** 연속 위반 횟수 기준. 기본 1 */
  readonly consecutive?: number;
  readonly description: string;
}

export interface MetricSpec {
  readonly name: string;
  readonly unit: string;
  readonly category: IncidentCategory;
  readonly allowedAttributes: readonly string[];
  readonly description: string;
}

/** 데스크톱 앱 기본 성능 예산표. 관리 체계의 기준값으로 쓴다 */
export const DEFAULT_BUDGETS: readonly PerformanceBudget[] = [
  { target: 'web.long_task', kind: 'metric', category: 'frame', direction: 'gt', warn: 100, critical: 250, unit: 'ms', description: '메인 스레드 블로킹 Long Frame' },
  { target: 'render.fps', kind: 'metric', category: 'frame', direction: 'lt', warn: 45, critical: 30, unit: 'fps', consecutive: 2, description: '지속 FPS 저하' },
  { target: 'render.frame_p95', kind: 'metric', category: 'frame', direction: 'gt', warn: 24, critical: 50, unit: 'ms', consecutive: 2, description: '프레임 시간 p95 저하' },
  { target: 'render.commit_ms', kind: 'metric', category: 'render', direction: 'gt', warn: 24, critical: 80, unit: 'ms', description: '느린 React 커밋' },
  { target: 'render.anchor_measure_ms', kind: 'metric', category: 'render', direction: 'gt', warn: 16, critical: 50, unit: 'ms', description: '문서 앵커 DOM 측정 지연' },
  { target: 'render.decorations_ms', kind: 'metric', category: 'render', direction: 'gt', warn: 12, critical: 40, unit: 'ms', description: '탐색기 데코레이션 병합 지연' },
  { target: 'process.loop_delay_max', kind: 'metric', category: 'loop', direction: 'gt', warn: 80, critical: 250, unit: 'ms', description: 'Node 메인 이벤트 루프 지연' },
  { target: 'process.gc_ms', kind: 'metric', category: 'memory', direction: 'gt', warn: 40, critical: 120, unit: 'ms', description: 'V8 GC 정지 시간' },
  { target: 'process.memory', kind: 'metric', category: 'memory', direction: 'gt', warn: 900, critical: 1600, unit: 'MB', consecutive: 3, description: '프로세스 메모리(RSS) 과다' },
  { target: 'ipc.rate', kind: 'metric', category: 'ipc', direction: 'gt', warn: 120, critical: 300, unit: 'req/s', description: 'IPC 호출 폭주' },
  { target: 'ipc.payload_kb', kind: 'metric', category: 'ipc', direction: 'gt', warn: 512, critical: 2048, unit: 'KB', description: '대용량 IPC 페이로드' },
  { target: 'storage.record.*', kind: 'span', category: 'storage', direction: 'gt', warn: 30, critical: 120, unit: 'ms', description: 'SQLite 레코드 조회/저장 지연' },
  { target: 'index.*', kind: 'span', category: 'storage', direction: 'gt', warn: 80, critical: 300, unit: 'ms', description: '검색·링크 색인 처리 지연' },
];

/** 표준 메트릭 카탈로그. 고카디널리티 키(문서 경로·임의 ID) 유입을 막기 위한 기준표 */
export const TELEMETRY_CATALOG: readonly MetricSpec[] = [
  { name: 'render.fps', unit: 'fps', category: 'frame', allowedAttributes: ['jank', 'dropped', 'frames'], description: '실시간 렌더러 FPS' },
  { name: 'render.frame_p50', unit: 'ms', category: 'frame', allowedAttributes: ['frames'], description: '프레임 간격 중앙값' },
  { name: 'render.frame_p95', unit: 'ms', category: 'frame', allowedAttributes: ['frames'], description: '프레임 간격 p95' },
  { name: 'render.frame_max', unit: 'ms', category: 'frame', allowedAttributes: ['frames'], description: '구간 최대 프레임 간격' },
  { name: 'render.jank_frames', unit: 'count', category: 'frame', allowedAttributes: ['threshold_ms'], description: '20ms 이상 버벅임 프레임 수' },
  { name: 'render.heap_mb', unit: 'MB', category: 'memory', allowedAttributes: ['limit_mb'], description: '렌더러 JS 힙 사용량' },
  { name: 'render.dom_nodes', unit: 'count', category: 'memory', allowedAttributes: [], description: '렌더러 DOM 노드 수' },
  { name: 'render.commit_ms', unit: 'ms', category: 'render', allowedAttributes: ['id', 'phase', 'commits', 'p95_ms', 'max_ms'], description: 'React Profiler 커밋 시간' },
  { name: 'render.anchor_measure_ms', unit: 'ms', category: 'render', allowedAttributes: ['anchors', 'count'], description: '문서 앵커 범위 측정 시간' },
  { name: 'render.decorations_ms', unit: 'ms', category: 'render', allowedAttributes: ['entries', 'providers'], description: '파일 데코레이션 병합 시간' },
  { name: 'web.long_task', unit: 'ms', category: 'frame', allowedAttributes: ['blocked_ms', 'js_ms', 'layout_style_ms', 'script', 'file', 'invoker', 'scripts_count', 'top_scripts'], description: '50ms 이상 Long Frame / Long Task' },
  { name: 'process.cpu', unit: '%', category: 'loop', allowedAttributes: ['process_type', 'pid'], description: '프로세스 CPU 점유율' },
  { name: 'process.memory', unit: 'MB', category: 'memory', allowedAttributes: ['process_type', 'pid'], description: '프로세스 RSS / WorkingSet 메모리' },
  { name: 'process.heap', unit: 'MB', category: 'memory', allowedAttributes: ['external_mb', 'array_buffers_mb'], description: 'Node V8 힙 사용량' },
  { name: 'process.loop_delay_max', unit: 'ms', category: 'loop', allowedAttributes: ['p95_ms'], description: 'Node 이벤트 루프 최대 지연' },
  { name: 'process.gc_ms', unit: 'ms', category: 'memory', allowedAttributes: ['count', 'major_count'], description: 'V8 GC 정지 누적 시간' },
  { name: 'ipc.rate', unit: 'req/s', category: 'ipc', allowedAttributes: ['top_channel', 'top_count', 'channels'], description: '초당 IPC 요청 수' },
  { name: 'ipc.payload_kb', unit: 'KB', category: 'ipc', allowedAttributes: ['channel', 'direction'], description: 'IPC 페이로드 추정 크기' },
  { name: 'files.watch_burst', unit: 'count', category: 'storage', allowedAttributes: ['window_ms'], description: '파일 감시 이벤트 버스트 크기' },
];
