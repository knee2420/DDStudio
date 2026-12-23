import type { Conversation, ConversationList, RunContext } from '../src/index';
import type { Pacer } from './pacer';

/** 시험이 한 일 하나. 확인(check)에는 실제 결과가 붙는다 */
export type Step = { kind: 'do'; text: string } | { kind: 'check'; text: string; actual: string; pass: boolean };

export interface Check {
  title: string;
  /** 무엇을 하는지. 사람이 직접 따라 할 수 있게 적는다 */
  steps: string;
  run: (t: Tester) => Promise<void>;
}
export interface DemoHandle {
  conversation: () => Conversation;
  list: ConversationList | null;
  runs: { prompt: string; context: RunContext }[];
  pacer: Pacer;
}

const WAIT_MS = 5000;
/** 천천히 볼 때 읽을 시간 */
const DO_MS = 1300;
const CHECK_MS = 1800;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const KEYS: Record<string, string> = { Enter: '엔터' };

/** 스토리북 화면을 사람처럼 눌러 보고 기대와 실제를 적는다. 자동 테스트도 같은 것을 쓴다 */
export class Tester {
  /** 마지막으로 찾은 것. 확인할 때 어디를 봤는지 테두리로 알린다 */
  private seen: Element[] = [];
  constructor(
    readonly root: HTMLElement,
    readonly demo: DemoHandle,
    private readonly onStep: (step: Step) => void,
  ) {}

  /** 확인창처럼 화면 맨 위에 뜨는 것은 데모 상자 밖에 그려진다 */
  private areas(): Element[] {
    return [this.root, ...Array.from(document.body.children).filter((el) => !el.contains(this.root) && !el.matches('.ad-now'))];
  }
  all(selector: string): HTMLElement[] {
    const found = this.areas().flatMap((area) => Array.from(area.querySelectorAll<HTMLElement>(selector)));
    this.seen = found;
    return found;
  }
  text(selector: string): string {
    return this.all(selector).map((el) => el.textContent.trim()).join(' | ');
  }
  /** 단추 이름이나 보이는 글로 찾는다. 여러 개면 마지막 것 */
  button(name: string): HTMLButtonElement | undefined {
    const found = (this.all('button, [role=menuitem], [role=option]') as HTMLButtonElement[]).findLast(
      (el) => !el.disabled && (el.getAttribute('aria-label') === name || el.textContent.trim() === name),
    );
    this.seen = found ? [found] : [];
    return found;
  }

  private async until<T>(get: () => T, ok: (value: T) => boolean, limitMs = WAIT_MS): Promise<T> {
    const { pacer } = this.demo;
    // 천천히 볼 때는 가짜 에이전트도 느리므로 더 기다린다
    const deadline = Date.now() + limitMs * (pacer.watching ? 4 : 1);
    let value = get();
    while (!ok(value) && Date.now() < deadline) {
      await pause(25);
      pacer.check();
      value = get();
    }
    return value;
  }
  /** 볼 곳에 테두리를 치고 적은 뒤 쉰다 */
  private async show(step: Step, targets: Element[], ms: number) {
    this.onStep(step);
    const { pacer } = this.demo;
    if (pacer.watching) for (const el of targets) el.setAttribute('data-now', step.kind === 'check' && !step.pass ? 'fail' : step.kind);
    try {
      await pacer.pause(ms);
    } finally {
      for (const el of targets) el.removeAttribute('data-now');
    }
  }
  /** 할 일을 먼저 알리고 나서 한다. 쉬는 사이에 화면이 다시 그려졌을 수 있어 대상을 한 번 더 찾는다 */
  async act<E extends Element>(text: string, find: () => E | undefined, action: (el: E) => void) {
    const target = await this.until(find, Boolean);
    if (!target) throw new Error(`할 수 없습니다: ${text}`);
    await this.show({ kind: 'do', text }, [target], DO_MS);
    action(find() ?? target);
    await pause(50);
  }

  async click(name: string) {
    await this.act(`「${name}」 누르기`, () => this.button(name), (el) => el.click());
  }
  private input(label: string) {
    return this.all(`[aria-label="${label}"]`).find((el) => 'value' in el) as HTMLTextAreaElement | undefined;
  }
  async type(text: string, label = '메시지 입력') {
    await this.act(`"${text}" 쓰기`, () => this.input(label), (input) => {
      input.focus();
      // React는 값을 직접 넣으면 모르므로 원래의 설정 함수를 부른 뒤 알린다
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  async press(key: string, label = '메시지 입력') {
    await this.act(`${KEYS[key] ?? key} 누르기`, () => this.input(label), (input) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
  }
  async ask(text: string) {
    await this.type(text);
    await this.press('Enter');
  }
  /** 화면을 거치지 않고 코드로 보낸다. 답이 끝날 때까지 기다린다 */
  async send(text: string) {
    await this.show({ kind: 'do', text: `코드로 보내기: ${text}` }, [], DO_MS);
    await this.demo.conversation().send(text);
  }
  async idle() {
    await pause(50);
    const phase = () => this.demo.conversation().getState().phase;
    if (phase() === 'idle') return;
    this.onStep({ kind: 'do', text: '답이 끝날 때까지 기다리기' });
    // 창이 가려지면 브라우저가 느려지므로, 오래 걸려도 답이 늘고 있으면 계속 기다린다
    let last = phase();
    let before: unknown;
    while (last !== 'idle' && before !== this.demo.conversation().getState()) {
      before = this.demo.conversation().getState();
      last = await this.until(phase, (now) => now === 'idle');
    }
    if (last !== 'idle') throw new Error(`답이 끝나지 않았습니다: ${last}`);
  }
  async drop(...files: File[]) {
    await this.act(`파일 끌어 놓기: ${files.map((f) => f.name).join(', ')}`, () => this.all('.agent-composer')[0], (zone) => {
      const dataTransfer = new DataTransfer();
      for (const file of files) dataTransfer.items.add(file);
      zone.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
    });
  }
  async select(selector: string) {
    await this.act('글 고르기', () => this.all(selector).at(-1), (el) => window.getSelection()!.selectAllChildren(el));
    await pause(50);
  }

  /** ok가 될 때까지 기다린다. 끝내 안 되면 마지막 값을 실패로 적는다 */
  async expect<T>(expected: string, get: () => T, ok: (value: T) => boolean = Boolean) {
    this.seen = [];
    const value = await this.until(get, ok);
    const targets = this.seen;
    await this.show(
      { kind: 'check', text: expected, actual: typeof value === 'string' ? value : (JSON.stringify(value) ?? '없음'), pass: ok(value) },
      targets,
      CHECK_MS,
    );
  }
}
