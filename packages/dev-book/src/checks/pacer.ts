export type Pace = 'slow' | 'step' | 'fast';
export const PACES: { value: Pace; label: string }[] = [
  { value: 'slow', label: '천천히' },
  { value: 'step', label: '한 단계씩' },
  { value: 'fast', label: '빠르게' },
];

/** 시험을 그만두었다는 신호. 실패와 구별한다 */
export class Stopped extends Error {}

/** 시험의 속도를 정한다. 도중에 바꿔도 바로 따른다 */
export class Pacer {
  private stopped = false;
  private release: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitMs = 0;

  constructor(private mode: Pace) {}

  get watching() {
    return this.mode !== 'fast';
  }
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
    this.waitMs = ms;
    await new Promise<void>((resolve) => {
      this.release = resolve;
      this.schedule();
    });
    clearTimeout(this.timer);
    this.release = null;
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
