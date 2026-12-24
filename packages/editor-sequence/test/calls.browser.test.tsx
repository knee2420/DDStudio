import 'design-kit/tokens/base.css';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { LibraryFile, NewNode } from '../src/index';
import { SequenceEditor } from '../src/react';
import { compare, libraryFile, openSequence } from './support';

const vault = libraryFile('vault', 'Vault에서 찾기', [{ text: '화면 → 저장소 : 찾기' }], { give: '찾을 말', take: '글' }, ['화면', '저장소']);
const CALL = { text: '[부르기 : Vault에서 찾기] `vault`', children: [{ text: '주는 것 : 찾을 말' }, { text: '받는 것 : 글' }, { text: '여기서만 : 시킨 문서부터' }] };

let close = () => {};
afterEach(() => close());
const go = vi.fn();
const listeners = new Set<() => void>();
let files: readonly LibraryFile[];
let doc: ReturnType<typeof openSequence>;
const setFiles = (next: readonly LibraryFile[]) => {
  files = next;
  for (const listener of listeners) listener();
};
const open = async (steps: NewNode[], { own = 'own', reveal }: { own?: string; reveal?: (ids: string[]) => string } = {}) => {
  go.mockClear();
  files = [vault];
  doc = openSequence(['사람', '화면', '에이전트'], steps);
  const host = document.createElement('div');
  host.style.cssText = 'height:800px;width:1200px';
  document.body.append(host);
  const root = createRoot(host);
  const library = { own, getFiles: () => files, subscribe: (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener)), open: go };
  const review = { compare, loadAccepted: () => [], saveAccepted: () => {} };
  root.render(<SequenceEditor port={doc.port} review={review} library={library} reveal={reveal?.(doc.port.getRoots()[1]!.children.map((node) => node.id))} />);
  close = () => (root.unmount(), host.remove());
  await expect.poll(() => host.querySelector('.dd-seq-surface')).not.toBeNull();
};
const button = (name: string) => [...document.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') ?? one.textContent?.trim()) === name)!;
const box = () => document.querySelector<HTMLElement>('.dd-seq-call-box')!;
const inside = () => [...document.querySelectorAll('[data-inside]')].map((row) => row.getAttribute('aria-label'));
const callId = () => doc.port.getRoots()[1]!.children.find((node) => node.text.startsWith('[부르기'))!.id;
const item = (name: string) => [...document.querySelectorAll('[role=menuitem]')].find((one) => one.textContent!.startsWith(name));

it('부르기는 이름과 여기서만 다른 것을 보이고, 제자리에서 펼치고 접는다', async () => {
  await open([CALL, { text: '사람 → 화면 : 끝' }]);
  const call = document.querySelector('.dd-seq-call')!;
  expect(call.textContent).toContain('여기서만 : 시킨 문서부터');
  expect(call.textContent).not.toContain('주는 것');
  const height = box().offsetHeight;
  await userEvent.click(button('Vault에서 찾기 펼치기'));
  await expect.poll(inside).toEqual(['화면에서 저장소로, 찾기']);
  expect(box().offsetHeight).toBeGreaterThan(height);
  expect(document.querySelector('[data-borrowed]')!.textContent).toBe('저장소');
  // 다음 단계가 펼친 것 아래로 밀린다
  const last = [...document.querySelectorAll('[data-row-id]')].at(-1)!;
  expect(last.getBoundingClientRect().top).toBeGreaterThanOrEqual(box().getBoundingClientRect().bottom);
  await userEvent.click(button('Vault에서 찾기 접기'));
  await expect.poll(inside).toEqual([]);
  expect(document.querySelector('[data-borrowed]')).toBeNull();
});

it('펼친 원문은 고치지 못하고, 누르면 부르기를 고른다', async () => {
  await open([CALL]);
  const before = doc.steps();
  await userEvent.click(button('Vault에서 찾기 펼치기'));
  await expect.poll(inside).toHaveLength(1);
  await userEvent.dblClick(document.querySelector('[data-inside] .dd-seq-label')!);
  expect(document.querySelector('.dd-seq-inline')).toBeNull();
  await expect.poll(() => document.querySelector('.dd-seq-call')!.getAttribute('aria-selected')).toBe('true');
  expect(doc.steps()).toEqual(before);
});

it('원문으로 가고, 어느 줄에서 갔는지 알린다', async () => {
  await open([CALL]);
  await userEvent.click(button('Vault에서 찾기 원문으로 가기'));
  expect(go.mock.lastCall).toEqual(['vault', { from: callId() }]);
  await userEvent.dblClick(document.querySelector('.dd-seq-call .dd-seq-label')!);
  expect(go).toHaveBeenCalledTimes(2);
});

it('줄 사이와 도구 줄에서 원문을 골라 끼우고, 여기서만 다른 것을 적는다', async () => {
  await open([{ text: '사람 → 화면 : 가' }, { text: '화면 → 사람 : 나' }]);
  await userEvent.click(document.querySelectorAll('[aria-label="여기에 부르기 넣기"]')[1]!);
  await expect.poll(() => item('Vault에서 찾기')).toBeTruthy();
  await userEvent.click(item('Vault에서 찾기')!);
  await expect.poll(() => doc.steps()).toEqual(['사람 → 화면 : 가', '[부르기 : Vault에서 찾기] `vault`', '  주는 것 : 찾을 말', '  받는 것 : 글', '화면 → 사람 : 나']);
  await expect.poll(() => document.querySelector('[aria-label="여기서만"]')).not.toBeNull();
  await userEvent.fill(document.querySelector('[aria-label="여기서만"]')!, '하나\n둘');
  await userEvent.tab();
  await expect.poll(() => doc.steps().slice(4, 6)).toEqual(['  여기서만 : 하나', '  여기서만 : 둘']);

  await userEvent.click(button('부르기'));
  await expect.poll(() => item('Vault에서 찾기')).toBeTruthy();
  await userEvent.click(item('Vault에서 찾기')!);
  await expect.poll(() => document.querySelectorAll('.dd-seq-call').length).toBe(2);
});

it('원문이 바뀌거나 사라지면 표시하고, 단추로 맞춘다', async () => {
  await open([CALL]);
  expect(document.querySelector('.dd-seq-trouble')).toBeNull();
  setFiles([libraryFile('vault', '문서 찾기', [], { give: '찾을 말, 범위', take: '글' })]);
  await expect.poll(() => box().hasAttribute('data-trouble')).toBe(true);
  expect(document.querySelector('.dd-seq-call .dd-seq-label')!.textContent).toBe('문서 찾기');
  await userEvent.click(document.querySelector('.dd-seq-wrong')!);
  await userEvent.click(button('원문에 맞추기'));
  await expect.poll(() => box().hasAttribute('data-trouble')).toBe(false);
  expect(doc.steps()).toEqual(['[부르기 : 문서 찾기] `vault`', '  주는 것 : 찾을 말, 범위', '  받는 것 : 글', '  여기서만 : 시킨 문서부터']);
  setFiles([]);
  await expect.poll(() => document.querySelector('.dd-seq-trouble')?.getAttribute('title')).toBe('원문을 찾지 못했습니다');
});

it('원문에서 부르는 법을 적고, 쓰이는 곳으로 간다', async () => {
  await open([{ text: '사람 → 화면 : 가' }], { own: 'new' });
  await userEvent.click(button('공통 원문으로 만들기'));
  await expect.poll(() => document.querySelector('[aria-label="주는 것"]')).not.toBeNull();
  await userEvent.fill(document.querySelector('[aria-label="주는 것"]')!, '찾을 말');
  await userEvent.tab();
  await expect.poll(() => doc.outline(2)).toEqual(['부르는 법', '  주는 것 : 찾을 말', '  받는 것 :']);

  close();
  const scenario = libraryFile('one', '시나리오', [CALL]);
  await open([], { own: 'vault' });
  setFiles([vault, scenario]);
  await expect.poll(() => button('시나리오')).toBeTruthy();
  await userEvent.click(button('시나리오'));
  expect(go.mock.lastCall).toEqual(['one', { rowId: scenario.sequence!.items[0]!.id }]);
});

it('돌아오면 떠났던 줄을 골라 보인다', async () => {
  await open([...Array.from({ length: 30 }, (_, i) => ({ text: `사람 → 화면 : ${i}` })), CALL], { reveal: (ids) => ids.at(-1)! });
  const call = document.querySelector('.dd-seq-call')!;
  expect(call.getAttribute('aria-selected')).toBe('true');
  await expect.poll(() => call.getBoundingClientRect().bottom <= document.querySelector('.dd-seq-scroll')!.getBoundingClientRect().bottom).toBe(true);
});

it('펼친 부르기도 끌어서 통째로 옮긴다', async () => {
  await open([CALL, { text: '사람 → 화면 : 끝' }]);
  await userEvent.click(button('Vault에서 찾기 펼치기'));
  await expect.poll(inside).toHaveLength(1);
  const grab = document.querySelector('.dd-seq-call > .dd-seq-grab')!;
  const at = grab.getBoundingClientRect();
  const end = [...document.querySelectorAll('[data-row-id]')].at(-1)!.getBoundingClientRect().bottom;
  const fire = (target: EventTarget, type: string, y: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: at.x + 20, clientY: y }));
  fire(grab, 'pointerdown', at.y + 10);
  fire(window, 'pointermove', at.y + 60);
  fire(window, 'pointermove', end);
  fire(window, 'pointerup', end);
  await expect.poll(() => doc.steps()[0]).toBe('사람 → 화면 : 끝');
  expect(inside()).toHaveLength(1);
});

it('부르는 원문이 쓰는 세로줄은 지우지 못한다', async () => {
  await open([CALL]);
  expect([button('화면 지우기'), button('에이전트 지우기')].map(Boolean)).toEqual([false, true]);
});
