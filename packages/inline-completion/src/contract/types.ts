/** 커서 앞뒤의 글 */
export interface CompletionPlace {
  /** 문서 처음부터 커서까지 */
  before: string;
  after: string;
  /** 커서가 있는 문단의 앞부분과 뒷부분 */
  blockBefore: string;
  blockAfter: string;
}

export type CompletionState =
  | { status: 'idle' }
  /** 멈추기를 기다린다 */
  | { status: 'waiting' }
  | { status: 'asking' }
  | { status: 'shown'; text: string }
  | { status: 'failed'; error: unknown };

export interface CompletionRequest {
  signal: AbortSignal;
  /** 다듬을 때 사람이 고른 말 */
  instruction: string | null;
  /** 다듬을 때 앞서 보이던 제안 */
  previous: string | null;
}

export interface InlineCompletionOptions<P extends CompletionPlace> {
  /** 이어질 글. 쓸 것이 없으면 빈 글 */
  request(place: P, options: CompletionRequest): Promise<string>;
  /** 화면에 그린다. null이면 지운다 */
  show(text: string | null): void;
  /** 멈추면 저절로 부탁할지. 부탁하기 바로 앞에 묻는다. 비우면 늘 */
  auto?(): boolean;
  delayMs?: number;
}

export interface InlineCompletion<P extends CompletionPlace> {
  /** 글이나 커서가 바뀌었을 때. 글을 고르고 있거나 조합 중이면 null */
  moved(place: P | null): void;
  /** 기다리지 않고 부탁한다. instruction이 있으면 보이는 제안을 다듬는다 */
  ask(place: P, instruction?: string): Promise<void>;
  /** 밖에서 받은 글을 제안으로 보인다. 빈 글이면 아무것도 하지 않는다 */
  offer(place: P, text: string): void;
  /** 받았다. 남은 글이 있으면 그것을 준다 */
  accepted(left?: string | null): void;
  /** 버렸다. 글이 바뀔 때까지 저절로 부탁하지 않는다 */
  dismissed(): void;
  getState(): CompletionState;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
