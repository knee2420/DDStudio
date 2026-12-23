import type { Pacer } from './pacer';

/** 시험이 한 일 하나. 확인(check)에는 실제 결과가 붙는다 */
export type Step = { kind: 'do'; text: string } | { kind: 'check'; text: string; actual: string; pass: boolean };

export interface KeyOptions {
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

const WAIT_MS = 5000;
/** 천천히 볼 때 읽을 시간 */
const DO_MS = 1300;
const CHECK_MS = 1800;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const KEYS: Record<string, string> = { Enter: '엔터', Backspace: '백스페이스', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' };

/**
 * 스토리북 화면을 사람처럼 눌러 보고 기대와 실제를 적는다. 자동 테스트도 같은 것을 쓴다.
 * 이벤트를 흉내 내는 것이라 브라우저의 기본 동작(Tab으로 초점 옮기기 등)은 일어나지 않는다.
 */
export class Tester<D> {
  /** 마지막으로 찾은 것. 확인할 때 어디를 봤는지 테두리로 알린다 */
  private seen: Element[] = [];
  constructor(
    readonly root: HTMLElement,
    readonly demo: D,
    private readonly pacer: Pacer,
    private readonly onStep: (step: Step) => void,
  ) {}

  /** 메뉴나 확인창처럼 화면 맨 위에 뜨는 것은 데모 상자 밖에 그려진다 */
  all(selector: string): HTMLElement[] {
    const outside = Array.from(document.body.children).filter((el) => !el.contains(this.root) && !el.matches('.db-now'));
    const found = [this.root, ...outside].flatMap((area) => Array.from(area.querySelectorAll<HTMLElement>(selector)));
    this.seen = found;
    return found;
  }
  text(selector: string): string {
    return this.all(selector).map((el) => el.textContent.trim()).join(' | ');
  }
  /** 단추 이름이나 보이는 글로 찾는다. 여러 개면 마지막 것 */
  button(name: string, within = ''): HTMLElement | undefined {
    const found = this.all(['button', '[role=menuitem]', '[role=option]', '[role=checkbox]', '[role=link]'].map((role) => `${within} ${role}`).join()).findLast(
      (el) => !el.matches(':disabled, [aria-disabled=true]') && (el.getAttribute('aria-label') === name || el.textContent.trim() === name),
    );
    this.seen = found ? [found] : [];
    return found;
  }

  private async until<T>(get: () => T, ok: (value: T) => boolean): Promise<T> {
    const deadline = Date.now() + WAIT_MS;
    let value = get();
    while (!ok(value) && Date.now() < deadline) {
      await pause(25);
      this.pacer.check();
      value = get();
    }
    return value;
  }
  /** 볼 곳에 테두리를 치고 적은 뒤 쉰다 */
  private async show(step: Step, targets: Element[], ms: number) {
    this.onStep(step);
    if (this.pacer.watching) for (const el of targets) el.setAttribute('data-now', step.kind === 'check' && !step.pass ? 'fail' : step.kind);
    try {
      await this.pacer.pause(ms);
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
  /** 화면을 거치지 않고 코드로 하는 일 */
  async code(text: string, action: () => unknown) {
    await this.show({ kind: 'do', text: `코드로: ${text}` }, [], DO_MS);
    await action();
    await pause(50);
  }

  /** within: 이 안에 있는 단추만 찾는다 (CSS 선택자) */
  async click(name: string, { within, ctrl }: { within?: string; ctrl?: boolean } = {}) {
    await this.act(`${ctrl ? 'Ctrl을 누른 채 ' : ''}「${name}」 누르기`, () => this.button(name, within), (el) => {
      // 메뉴 항목은 마우스가 올라와 있어야 눌린 것으로 본다
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }));
      el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: ctrl, detail: 1 }));
    });
  }
  /** 지금 초점이 있는 곳에 이어서 쓴다 */
  async type(text: string) {
    await this.act(`"${text}" 쓰기`, () => this.focused(), () => void document.execCommand('insertText', false, text));
  }
  /** 지금 초점이 있는 곳에서 누른다 */
  async press(key: string, options: KeyOptions = {}) {
    const name = [options.ctrl && 'Ctrl', options.shift && 'Shift', options.alt && 'Alt', KEYS[key] ?? key].filter(Boolean).join('+');
    await this.act(`${name} 누르기`, () => this.focused(), (el) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: options.ctrl, shiftKey: options.shift, altKey: options.alt, bubbles: true, cancelable: true }));
    });
  }
  private focused(): Element | undefined {
    const el = document.activeElement;
    return el && el !== document.body ? el : undefined;
  }

  /** ok가 될 때까지 기다린다. 끝내 안 되면 마지막 값을 실패로 적는다 */
  async expect<T>(expected: string, get: () => T, ok: (value: T) => boolean = Boolean) {
    this.seen = [];
    const value = await this.until(get, ok);
    const actual = typeof value === 'string' ? value : (JSON.stringify(value) ?? '없음');
    await this.show({ kind: 'check', text: expected, actual, pass: ok(value) }, this.seen, CHECK_MS);
  }
}
