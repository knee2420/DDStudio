export type UpdateChannel = 'latest' | 'beta' | 'alpha';

export type UpdateState =
  | { step: 'idle' }
  | { step: 'checking' }
  | { step: 'up-to-date' }
  | { step: 'available'; version: string }
  | { step: 'downloading'; version: string; percent: number }
  /** 다시 시작하면 설치된다 */
  | { step: 'ready'; version: string }
  | { step: 'error'; during: 'check' | 'download'; message: string; version?: string };

/** 실제 업데이트 도구를 잇는 자리 */
export interface UpdatePort {
  /** 새 버전이 없으면 null */
  check(): Promise<{ version: string } | null>;
  download(onProgress: (percent: number) => void): Promise<void>;
  install(): void;
}

export interface UpdateController {
  getState(): UpdateState;
  subscribe(listener: (state: UpdateState) => void): () => void;
  check(): Promise<void>;
  download(): Promise<void>;
  /** 준비됐을 때만 앱을 끄고 설치한다. 저장하지 않은 문서는 앱이 먼저 확인한다 */
  install(): boolean;
}
