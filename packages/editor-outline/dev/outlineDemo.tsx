import { featurePages, type Feature, type KeyOptions, type Tester } from 'dev-book/checks';
import { useSyncExternalStore, type ReactNode } from 'react';
import {
  createEmptyOutline,
  createOutlineEditorStore,
  createOutlineModel,
  serializeOutline,
  type OutlineDocument,
  type OutlineEditorStore,
  type OutlineModel,
  type OutlineNode,
} from '../src/index';
import { OutlineEditor, type OutlineHost } from '../src/react';
import './dev.css';

/** 견본 불릿. 시험에서 찾기 쉽게 처음 글자를 id로 쓴다 */
export const b = (text: string, children: OutlineNode[] = [], extra: Partial<OutlineNode> = {}): OutlineNode => ({ id: text, text, children, ...extra });

export const outlineOf = (title: string, ...rootNodes: OutlineNode[]): OutlineDocument => ({ ...createEmptyOutline(title), rootNodes });

export interface OutlineDemo {
  model: OutlineModel;
  store: OutlineEditorStore;
  host: OutlineHost;
  /** 앱에 부탁한 일. 진짜 앱이라면 창을 열거나 파일을 만든다 */
  asked: string[];
  show?: (document: OutlineDocument) => ReactNode;
}

interface OutlineFeature extends Feature<OutlineDemo> {
  document: () => OutlineDocument;
  /** ask: 앱에 부탁한 일을 적는다 */
  host?: (ask: (what: string) => void) => OutlineHost;
  /** 편집 화면 대신 보일 것 */
  show?: (document: OutlineDocument) => ReactNode;
}

export function OutlineWithFile({ demo: { model, store, host } }: { demo: Pick<OutlineDemo, 'model' | 'store' | 'host'> }) {
  const document = useSyncExternalStore(model.subscribe, model.getDocument);
  return (
    <div className="od-demo">
      <OutlineEditor model={model} store={store} host={host} />
      <aside>
        <h4>파일에 저장되는 글자</h4>
        <pre data-testid="file">{serializeOutline(document)}</pre>
      </aside>
    </div>
  );
}

export const featurePage = featurePages<OutlineDemo, OutlineFeature>({
  group: '기능 묶음',
  exportPath: 'editor-outline/react',
  setup: (feature, log) => {
    const asked: string[] = [];
    const model = createOutlineModel(feature.document());
    const ask = (what: string) => {
      asked.push(what);
      log(`앱에 부탁: ${what}`);
    };
    return { model, store: createOutlineEditorStore(model), host: feature.host?.(ask) ?? {}, asked, ...(feature.show && { show: feature.show }) };
  },
  render: (demo) => demo.show?.(demo.model.getDocument()) ?? <OutlineWithFile demo={demo} />,
});

type T = Tester<OutlineDemo>;

/** 트리를 "글자(하위 하위)" 꼴로 적는다 */
const write = (nodes: OutlineNode[]): string => nodes.map(({ text, children }) => (children.length > 0 ? `${text}(${write(children)})` : text)).join(' ');
export const shape = (t: T): string => write(t.demo.model.getDocument().rootNodes);
export const nodeOf = (t: T, id: string): OutlineNode | undefined => {
  const find = (nodes: OutlineNode[]): OutlineNode | undefined => nodes.reduce<OutlineNode | undefined>((found, node) => found ?? (node.id === id ? node : find(node.children)), undefined);
  return find(t.demo.model.getDocument().rootNodes);
};

export const row = (id: string) => `[data-row-id="${id}"]`;
const input = (t: T, id: string) => t.all(`${row(id)} .dd-outline-text`)[0];

/** 불릿 글자를 눌러 편집을 시작한다. caret을 주지 않으면 맨 끝 */
export async function edit(t: T, id: string, caret?: number) {
  const at = caret === undefined ? '맨 끝' : caret === 0 ? '맨 앞' : `${caret}번째 글자 뒤`;
  await t.act(`「${id}」 불릿의 ${at}을 누르기`, () => input(t, id), () => t.demo.store.getState().setFocus(id, caret ?? nodeOf(t, id)!.text.length));
}
/** 지금 쓰고 있는 불릿의 글자와 캐럿 자리. 예: 우|유 */
export function caretText(): string {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || !element.matches('.dd-outline-text')) return '(불릿을 쓰고 있지 않음)';
  const text = element.textContent;
  const at = window.getSelection()!.focusOffset;
  return `${text.slice(0, at)}|${text.slice(at)}`;
}

const center = (el: Element) => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { clientX: left + Math.min(width / 2, 60), clientY: top + height / 2 };
};
/** 한 불릿에서 다른 불릿까지 마우스로 끌어 고른다 */
export async function dragSelect(t: T, from: string, to: string) {
  await t.act(`「${from}」에서 「${to}」까지 끌기`, () => input(t, from), (el) => {
    const mouse = (type: string, target: EventTarget, at: Element) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, ...center(at) }));
    mouse('mousedown', el, el);
    mouse('mousemove', window, input(t, to)!);
    mouse('mouseup', window, input(t, to)!);
  });
}

type Zone = 'before' | 'after' | 'inside';
const ZONES: Record<Zone, string> = { before: '위', after: '아래', inside: '글자 오른쪽' };
const dragEvent = (type: string, at: { clientX: number; clientY: number }, dataTransfer: DataTransfer, alt = false) =>
  new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, altKey: alt, ...at });

/** 불릿 점을 잡아 다른 불릿에 놓는다 */
export async function dragBullet(t: T, from: string, to: string, zone: Zone, { alt = false }: KeyOptions = {}) {
  await t.act(`${alt ? 'Alt를 누른 채 ' : ''}「${from}」의 점을 끌어 「${to}」의 ${ZONES[zone]}에 놓기`, () => t.all(`${row(from)} .dd-outline-dot`)[0], (dot) => {
    const data = new DataTransfer();
    const target = t.all(row(to))[0];
    const rect = target.getBoundingClientRect();
    const text = target.querySelector('[data-row-text]')!.getBoundingClientRect();
    const at = {
      clientX: text.left + (zone === 'inside' ? 40 : 4),
      clientY: rect.top + rect.height * (zone === 'before' ? 0.1 : 0.7),
    };
    dot.dispatchEvent(dragEvent('dragstart', at, data));
    target.dispatchEvent(dragEvent('dragover', at, data, alt));
    target.dispatchEvent(dragEvent('drop', at, data, alt));
    dot.dispatchEvent(dragEvent('dragend', at, data));
  });
}
/** 밖에서 끌어온 것을 불릿이나 빈 곳에 놓는다 */
export async function dropOutside(t: T, what: string, id: string | null, fill: (data: DataTransfer) => void) {
  await t.act(`${what}을(를) ${id ? `「${id}」에` : '빈 곳에'} 끌어다 놓기`, () => t.all(id ? row(id) : '.dd-outline-scroll')[0], (target) => {
    const data = new DataTransfer();
    fill(data);
    target.dispatchEvent(dragEvent('dragover', center(target), data));
    target.dispatchEvent(dragEvent('drop', center(target), data));
  });
}

/** 복사·잘라내기를 누르고 클립보드에 담긴 것을 돌려준다 */
export async function copy(t: T, kind: 'copy' | 'cut' = 'copy'): Promise<DataTransfer> {
  const clipboardData = new DataTransfer();
  await t.act(kind === 'copy' ? 'Ctrl+C 누르기' : 'Ctrl+X 누르기', () => document.activeElement ?? undefined, (el) => {
    el.dispatchEvent(new ClipboardEvent(kind, { bubbles: true, cancelable: true, clipboardData }));
  });
  return clipboardData;
}
export async function paste(t: T, what: string, data: DataTransfer | string) {
  const clipboardData = typeof data === 'string' ? new DataTransfer() : data;
  if (typeof data === 'string') clipboardData.setData('text/plain', data);
  await t.act(`${what} 붙여 넣기`, () => document.activeElement ?? undefined, (el) => {
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  });
}
/** 불릿의 메뉴를 열고 항목을 차례로 누른다 */
export async function menu(t: T, id: string, ...items: string[]) {
  await t.click('불릿 메뉴', { within: row(id) });
  for (const item of items) {
    // 단축키가 함께 적힌 항목이 있어 앞부분으로 찾는다
    await t.act(`「${item}」 고르기`, () => t.all('[role=menuitem]').find((el) => el.textContent.startsWith(item)), (el) => {
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }));
      el.click();
    });
  }
}
