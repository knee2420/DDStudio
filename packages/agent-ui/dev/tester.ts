import type { Conversation, ConversationList, RunContext } from '../src/index';

export interface Expectation {
  expected: string;
  actual: string;
  pass: boolean;
}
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
}

const WAIT_MS = 5000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 스토리북 화면을 사람처럼 눌러 보고 기대와 실제를 적는다. 자동 테스트도 같은 것을 쓴다 */
export class Tester {
  readonly results: Expectation[] = [];
  constructor(
    readonly root: HTMLElement,
    readonly demo: DemoHandle,
  ) {}

  /** 확인창처럼 화면 맨 위에 뜨는 것은 데모 상자 밖에 그려진다 */
  private areas(): Element[] {
    return [this.root, ...Array.from(document.body.children).filter((el) => !el.contains(this.root))];
  }
  all(selector: string): HTMLElement[] {
    return this.areas().flatMap((area) => Array.from(area.querySelectorAll<HTMLElement>(selector)));
  }
  text(selector: string): string {
    return this.all(selector).map((el) => el.textContent.trim()).join(' | ');
  }
  /** 단추 이름이나 보이는 글로 찾는다. 여러 개면 마지막 것 */
  button(name: string): HTMLButtonElement | undefined {
    return (this.all('button, [role=menuitem], [role=option]') as HTMLButtonElement[]).findLast(
      (el) => !el.disabled && (el.getAttribute('aria-label') === name || el.textContent.trim() === name),
    );
  }

  private async until<T>(get: () => T, ok: (value: T) => boolean): Promise<T> {
    const deadline = Date.now() + WAIT_MS;
    let value = get();
    while (!ok(value) && Date.now() < deadline) {
      await pause(25);
      value = get();
    }
    return value;
  }
  async click(name: string) {
    const button = await this.until(() => this.button(name), Boolean);
    if (!button) throw new Error(`누를 수 있는 단추가 없습니다: ${name}`);
    button.click();
  }
  async input(label = '메시지 입력'): Promise<HTMLTextAreaElement | HTMLInputElement> {
    const found = await this.until(() => this.all(`[aria-label="${label}"]`).find((el) => 'value' in el), Boolean);
    if (!found) throw new Error(`입력칸이 없습니다: ${label}`);
    return found as HTMLTextAreaElement;
  }
  async type(text: string, label?: string) {
    const input = await this.input(label);
    input.focus();
    // React는 값을 직접 넣으면 모르므로 원래의 설정 함수를 부른 뒤 알린다
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await pause(50);
  }
  async press(key: string, label?: string) {
    (await this.input(label)).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await pause(50);
  }
  async ask(text: string) {
    await this.type(text);
    await this.press('Enter');
  }
  async idle() {
    await pause(50);
    await this.until(() => this.demo.conversation().getState().phase, (phase) => phase === 'idle');
  }
  async drop(...files: File[]) {
    const dataTransfer = new DataTransfer();
    for (const file of files) dataTransfer.items.add(file);
    const zone = this.all('.agent-composer')[0]!;
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
    await pause(50);
  }
  async select(selector: string) {
    const target = this.all(selector).at(-1);
    if (!target) throw new Error(`고를 글이 없습니다: ${selector}`);
    window.getSelection()!.selectAllChildren(target);
    await pause(100);
  }

  /** ok가 될 때까지 기다린다. 끝내 안 되면 마지막 값을 실패로 적는다 */
  async expect<T>(expected: string, get: () => T, ok: (value: T) => boolean = Boolean) {
    const value = await this.until(get, ok);
    this.results.push({ expected, actual: typeof value === 'string' ? value : (JSON.stringify(value) ?? '없음'), pass: ok(value) });
  }
}
