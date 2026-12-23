export type Pace = 'slow' | 'step' | 'fast';
export const PACES: { value: Pace; label: string }[] = [
  { value: 'slow', label: '천천히' },
  { value: 'step', label: '한 단계씩' },
  { value: 'fast', label: '빠르게' },
];

/** 시험을 그만두었다는 신호. 실패와 구별한다 */
export class Stopped extends Error {}

/** 시험의 속도를 정한다. 쉬는 동안(held)에는 가짜 에이전트도 함께 멈춰서, 천천히 봐도 빠를 때와 결과가 같다 */
export class Pacer {
  /** 시험 중인지. 직접 써 볼 때는 속도를 따로 둔다 */
  testing = false;
  held = false;
  stopped = false;
  private release: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitMs = 0;

  constructor(private mode: Pace) {}

  get watching() {
    return this.mode !== 'fast';
  }
  /** 가짜 에이전트가 낱말 하나를 내보내는 간격 */
  delayMs = () => (!this.testing ? 40 : this.watching ? 25 : 8);

  /** 쉬는 중에 바꿔도 바로 따른다 */
  setMode(mode: Pace) {
    this.mode = mode;
    this.schedule();
  }
  private schedule() {
    clearTimeout(this.timer);
    if (!this.release) return;
    if (this.mode === 'fast') this.release();
    else if (this.mode === 'slow') this.timer = setTimeout(this.release, this.waitMs);
  }
  /** 천천히면 정한 시간만큼, 한 단계씩이면 next()를 부를 때까지 쉰다 */
  async pause(ms: number) {
    this.check();
    if (!this.watching) return;
    this.held = true;
    this.waitMs = ms;
    await new Promise<void>((resolve) => {
      this.release = resolve;
      this.schedule();
    });
    clearTimeout(this.timer);
    this.release = null;
    this.held = false;
    this.check();
  }
  next = () => this.release?.();
  stop() {
    this.stopped = true;
    this.release?.();
  }
  check() {
    if (this.stopped) throw new Stopped();
  }
}
