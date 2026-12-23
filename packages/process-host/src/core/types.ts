export type ProcessState = 'idle' | 'starting' | 'running' | 'restarting' | 'stopping' | 'stopped' | 'failed';

export interface ExitInfo {
  code: number | null;
  signal: string | null;
}

export interface OutputLine {
  source: 'stdout' | 'stderr';
  text: string;
}

export interface TraceEntry {
  message: string;
  data?: string;
}

/** 띄운 프로세스 하나와의 연결. adapter가 만든다. */
export interface ProcessLink {
  readonly pid: number | undefined;
  request(method: string, params: unknown, signal: AbortSignal, onProgress?: (value: unknown) => void): Promise<unknown>;
  notify(method: string, params: unknown): void;
  onNotification(handler: (method: string, params: unknown) => void): void;
  onOutput(handler: (source: OutputLine['source'], text: string) => void): void;
  /** 프로세스가 끝나거나 시작하지 못하면 한 번 불린다 */
  onExit(handler: (exit: ExitInfo) => void): void;
  /** 자식의 자식까지 강제로 끝낸다 */
  kill(): void;
}

/** 프로세스를 띄우는 방법. node.ts와 electron.ts가 하나씩 준다. */
export type Launcher = (hooks: { onTrace?: (entry: TraceEntry) => void }) => ProcessLink;

export interface RestartPolicy {
  /** windowMs 안에 이 횟수를 넘겨 죽으면 failed로 멈춘다 */
  maxRestarts: number;
  windowMs: number;
  /** 첫 재시작까지 기다리는 시간. 연달아 죽을 때마다 두 배 */
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface ProcessHostOptions {
  launch: Launcher;
  startTimeoutMs?: number;
  /** 요청의 기본 제한 시간. false면 끝날 때까지 기다린다 */
  requestTimeoutMs?: number | false;
  /**
   * 취소하거나 시간이 지난 일이 실제로 멈추기를 기다리는 시간. 넘으면 프로세스를 강제로 끝내고 다시 띄운다.
   * 같은 프로세스에 있던 다른 요청도 함께 실패한다. false면 기다리지 않고, 일은 뒤에서 계속될 수 있다
   */
  cancelGraceMs?: number | false;
  /** 정상 종료를 기다리는 시간. 넘으면 강제로 끝낸다 */
  stopTimeoutMs?: number;
  restart?: Partial<RestartPolicy>;
  /** 응답이 없으면 멈춘 것으로 보고 강제 종료 뒤 재시작한다 */
  health?: { intervalMs: number; timeoutMs: number } | false;
  onTrace?: (entry: TraceEntry) => void;
  /** 하위 프로세스가 찍은 출력 한 줄마다 */
  onOutput?: (line: OutputLine) => void;
}

export interface ProcessStatus {
  state: ProcessState;
  pid: number | undefined;
  restarts: number;
  lastExit: ExitInfo | undefined;
  lastError: string | undefined;
}

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number | false;
  /** 이 일이 다른 응답을 막아도 되는 시간. 그동안은 건강 검사가 멈춘 것으로 보지 않는다 */
  mayBlockMs?: number;
  /** 하위 프로세스가 context.progress로 알릴 때마다 */
  onProgress?: (value: unknown) => void;
}

export interface ProcessHost {
  status(): ProcessStatus;
  /** 첫 응답을 받을 때까지 기다린다. 이미 실행 중이면 그대로 끝난다 */
  start(): Promise<void>;
  stop(): Promise<void>;
  request<T = unknown>(method: string, params?: unknown, options?: RequestOptions): Promise<T>;
  notify(method: string, params?: unknown): void;
  onNotification(handler: (method: string, params: unknown) => void): () => void;
  /** 최근 출력. 다시 띄워도 이어진다 */
  output(): readonly OutputLine[];
  onStatusChange(handler: (status: ProcessStatus) => void): () => void;
}

export interface ProcessPoolOptions extends ProcessHostOptions {
  /** 동시에 띄울 프로세스 수. 하나가 한 번에 한 가지 일만 한다 */
  size: number;
  /** 기다릴 수 있는 일의 수. 넘으면 queue_full로 거절한다 */
  maxQueue?: number;
}

export interface PoolStatus {
  queued: number;
  workers: (ProcessStatus & { busy: boolean })[];
}

export interface ProcessPool {
  status(): PoolStatus;
  /** 빈 프로세스에 맡기고, 없으면 줄을 선다. 제한 시간은 실제로 시작한 때부터 센다 */
  run<T = unknown>(method: string, params?: unknown, options?: RequestOptions & { onStart?: (worker: number) => void }): Promise<T>;
  /** 기다리는 일을 모두 취소하고 프로세스를 끝낸다. 그 뒤에 다시 맡기면 다시 띄운다 */
  stop(): Promise<void>;
  onStatusChange(handler: (status: PoolStatus) => void): () => void;
}
