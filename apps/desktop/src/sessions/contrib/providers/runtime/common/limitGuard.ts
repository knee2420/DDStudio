import type { Limits } from 'contracts';

type Exceeded = 'minutes' | 'rounds' | 'cost';

/** 정한 한도를 넘었는지 본다. 넘으면 사람에게 묻고, 더 하라고 하면 처음 정한 만큼을 더한다 */
export class LimitGuard {
  private allowed: Limits;
  private spentMs = 0;
  private startedAt: number | null = null;
  private humans = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private asking: Promise<boolean> | null = null;
  private stopped = false;
  rounds = 0;
  cost = 0;

  constructor(
    private readonly limits: Limits,
    /** true면 더 한다 */
    private readonly ask: (exceeded: Exceeded, limits: Limits) => Promise<boolean>,
    private readonly onStop: () => void,
  ) {
    this.allowed = limits;
  }

  get minutes(): number {
    return (this.spentMs + (this.startedAt === null ? 0 : Date.now() - this.startedAt)) / 60_000;
  }
  get isStopped(): boolean {
    return this.stopped;
  }

  start(): void {
    this.startedAt ??= Date.now();
    clearTimeout(this.timer);
    // 도구를 부르지 않고 길게 쓰기만 할 때도 멈춘다. 타이머가 셀 수 있는 가장 긴 때를 넘지 않게 한다
    const left = Math.min(2 ** 31 - 1, Math.max(0, (this.allowed.minutes - this.minutes) * 60_000));
    this.timer = setTimeout(() => void this.check().catch(() => undefined), left + 5);
  }
  pause(): void {
    clearTimeout(this.timer);
    if (this.startedAt === null) return;
    this.spentMs += Date.now() - this.startedAt;
    this.startedAt = null;
  }

  /** 사람을 기다리는 동안은 시간을 세지 않는다. 여럿이 함께 기다릴 수 있다 */
  async whileHuman<T>(work: () => Promise<T>): Promise<T> {
    if (this.humans++ === 0) this.pause();
    try {
      return await work();
    } finally {
      if (--this.humans === 0 && !this.stopped) this.start();
    }
  }

  /** 계속해도 되면 true. 묻고 있으면 답을 함께 기다린다 */
  async check(): Promise<boolean> {
    while (!this.stopped) {
      const exceeded = this.exceeded();
      if (exceeded === null) return true;
      this.asking ??= this.whileHuman(() => this.ask(exceeded, this.allowed)).then((more) => {
        if (more) this.allowed = { minutes: this.allowed.minutes + this.limits.minutes, rounds: this.allowed.rounds + this.limits.rounds, cost: this.allowed.cost === null ? null : this.allowed.cost + (this.limits.cost ?? 0) };
        else this.stop();
        return more;
      }).finally(() => (this.asking = null));
      await this.asking;
      if (!this.stopped) this.start();
    }
    return false;
  }
  private exceeded(): Exceeded | null {
    if (this.minutes >= this.allowed.minutes) return 'minutes';
    if (this.rounds > this.allowed.rounds) return 'rounds';
    if (this.allowed.cost !== null && this.cost >= this.allowed.cost) return 'cost';
    return null;
  }
  private stop(): void {
    this.stopped = true;
    this.pause();
    this.onStop();
  }
}
