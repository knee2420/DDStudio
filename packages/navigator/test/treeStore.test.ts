import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createTreeStore, type TreeItem, type TreeProvider, type TreeStore } from '../src/index';
import { createMemoryTreeProvider, findTreeProviderProblems, type MemoryTreeProvider } from '../src/testkit/index';

let provider: MemoryTreeProvider;
let store: TreeStore;
let stop: () => void;
const id = (label: string) => provider.idOf(label);
const labels = (parent: string | null = null) =>
  store.getState().folders.get(parent)?.children.map((child) => store.getState().items.get(child)!.label);

beforeEach(() => {
  vi.useFakeTimers();
  provider = createMemoryTreeProvider({ a: { 'a1': null, deep: { 'd1': null } }, b: {}, c: null });
  store = createTreeStore(provider);
  stop = store.connect();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

it('비었다가 나중에 채워져도 보인다', () => {
  provider = createMemoryTreeProvider({});
  store = createTreeStore(provider);
  store.connect();
  expect(labels()).toEqual([]);
  provider.add(null, '나중');
  expect(labels()).toEqual(['나중']);
});

it('다시 읽어도 그대로면 알리지 않는다', async () => {
  provider.setDelay(10);
  store = createTreeStore(provider);
  store.connect();
  await vi.advanceTimersByTimeAsync(50);
  const before = store.getState();
  const told = vi.fn();
  store.subscribe(told);
  store.refresh([null]);
  await vi.advanceTimersByTimeAsync(50);
  expect(told).not.toHaveBeenCalled();
  expect(store.getState()).toBe(before);
  provider.add(null, 'd');
  await vi.advanceTimersByTimeAsync(50);
  expect(labels()).toEqual(['a', 'b', 'c', 'd']);
});

it('펼칠 때만 하위를 읽는다', () => {
  expect(labels()).toEqual(['a', 'b', 'c']);
  expect(labels(id('a'))).toBeUndefined();
  store.setExpanded([id('a')]);
  expect(labels(id('a'))).toEqual(['a1', 'deep']);
});

it('저장한 펼침 상태를 위에서부터 되살린다', async () => {
  provider.setDelay(10);
  store = createTreeStore(provider, { expanded: [id('deep'), id('a')] });
  store.connect();
  await vi.advanceTimersByTimeAsync(50);
  expect(labels(id('deep'))).toEqual(['d1']);
});

it('바깥에서 추가·삭제돼도 나머지 펼침과 선택은 남고, 사라진 것만 빠진다', () => {
  store.setExpanded([id('a'), id('deep')]);
  store.select([id('a1'), id('c')]);
  provider.add(id('a'), 'a2');
  expect(labels(id('a'))).toEqual(['a1', 'deep', 'a2']);
  expect(store.getState().expanded).toEqual([id('a'), id('deep')]);

  const c = id('c');
  provider.remove(id('a'));
  expect(store.getState()).toMatchObject({ expanded: [], selected: [c] });
  expect([...store.getState().items.values()].map((item) => item.label)).toEqual(['b', 'c']);
});

it('접힌 폴더의 변경은 다시 펼칠 때 읽는다', () => {
  const a = id('a');
  store.setExpanded([a]);
  store.setExpanded([]);
  provider.add(a, 'a2');
  expect(labels(a)).toEqual(['a1', 'deep']);
  store.setExpanded([a]);
  expect(labels(a)).toEqual(['a1', 'deep', 'a2']);
});

it('실패를 그 폴더에 표시하고 다시 읽으면 낫는다', async () => {
  const a = id('a');
  provider.failNext('끊김');
  store.setExpanded([a]);
  await vi.advanceTimersByTimeAsync(1);
  expect(store.getState().folders.get(a)).toEqual({ status: 'error', children: [], error: '끊김' });
  expect(labels()).toEqual(['a', 'b', 'c']);
  store.refresh([a]);
  expect(labels(a)).toEqual(['a1', 'deep']);
});

it('늦게 온 옛 답이 새 답을 덮지 않는다', async () => {
  const answers: ((items: TreeItem[]) => void)[] = [];
  const signals: AbortSignal[] = [];
  const slow: TreeProvider = { getChildren: (_parent, signal) => (signals.push(signal), new Promise((resolve) => answers.push(resolve))) };
  store = createTreeStore(slow);
  store.connect();
  store.refresh();
  expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  answers[1]!([{ id: 'new', label: '새 답', isFolder: false }]);
  await Promise.resolve();
  answers[0]!([{ id: 'old', label: '옛 답', isFolder: false }]);
  await vi.advanceTimersByTimeAsync(1);
  expect(labels()).toEqual(['새 답']);
});

it('이름 바꾸기: 기다리는 동안 새 이름을 보이고, 실패하면 원래대로', async () => {
  provider.setDelay(10);
  const c = id('c');
  provider.failNext('잠긴 문서');
  const failed = store.rename(c, 'c2');
  expect(store.getState().pending.get(c)).toBe('c2');
  await vi.advanceTimersByTimeAsync(30);
  expect(await failed).toBe(false);
  expect(store.getState()).toMatchObject({ problem: '잠긴 문서' });
  expect(store.getState().pending.size).toBe(0);
  expect(labels()).toContain('c');

  const done = store.rename(c, ' c2 ');
  await vi.advanceTimersByTimeAsync(30);
  expect(await done).toBe(true);
  expect(labels()).toEqual(['a', 'b', 'c2']);
  expect(await store.rename(c, '  ')).toBe(false);
  expect(store.getState().problem).toBe('이름을 입력하세요');
});

it('자기 자신이나 자기 하위로는 옮길 수 없다', () => {
  store.setExpanded([id('a'), id('deep')]);
  expect(store.canMove([id('a')], id('a'))).toBe(false);
  expect(store.canMove([id('a')], id('deep'))).toBe(false);
  expect(store.canMove([id('a')], id('c'))).toBe(false);
  expect(store.canMove([id('c')], null)).toBe(false);
  expect(store.canMove([id('a')], id('b'))).toBe(true);
});

it('폴더와 그 안의 항목을 함께 옮기면 폴더째 옮기고, 펼침이 이어진다', async () => {
  store.setExpanded([id('a'), id('b')]);
  const move = vi.spyOn(provider, 'move');
  const moved = store.move([id('a'), id('a1')], id('b'));
  await vi.advanceTimersByTimeAsync(5);
  expect(await moved).toBe(true);
  expect(move).toHaveBeenCalledWith([id('a')], id('b'));
  expect(labels()).toEqual(['b', 'c']);
  expect(labels(id('b'))).toEqual(['a']);
  expect(labels(id('a'))).toEqual(['a1', 'deep']);
  expect(store.getState().expanded).toContain(id('a'));
});

it('읽지 않은 깊은 항목을 찾아가고, 없으면 false', async () => {
  provider.setDelay(5);
  const found = store.reveal(id('d1'));
  await vi.advanceTimersByTimeAsync(50);
  expect(await found).toBe(true);
  expect(store.getState().selected).toEqual([id('d1')]);
  expect(await store.reveal('없음')).toBe(false);
});

it('멈추면 읽기를 취소하고 더는 바뀌지 않는다', async () => {
  provider.setDelay(10);
  store.setExpanded([id('a')]);
  stop();
  provider.add(null, '늦음');
  await vi.advanceTimersByTimeAsync(50);
  expect(labels()).toEqual(['a', 'b', 'c']);
  expect(labels(id('a'))).toEqual([]);
});

it('규격을 어긴 Provider를 찾아낸다', async () => {
  expect(await findTreeProviderProblems(provider)).toEqual([]);
  const same: TreeProvider = { getChildren: (parent) => (parent ? [] : [{ id: 'x', label: 'x', isFolder: false }, { id: 'x', label: 'y', isFolder: false }]) };
  expect(await findTreeProviderProblems(same)).toEqual(['id가 겹칩니다: "y"(x)']);
});
