import 'design-kit/tokens/base.css';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { NewNode } from '../src/index';
import { SequenceEditor } from '../src/react';
import { compare, openSequence } from './support';

let accepted: string[] = [];
const review = { compare, loadAccepted: () => accepted, saveAccepted: (marks: string[]) => void (accepted = marks) };

let close = () => {};
let doc: ReturnType<typeof openSequence>;

const open = async (steps: NewNode[]) => {
  close();
  accepted = [];
  doc = openSequence(['사람', '화면', '에이전트'], steps);
  const host = document.createElement('div');
  host.style.cssText = 'height:800px;width:1200px';
  document.body.append(host);
  const root = createRoot(host);
  root.render(<SequenceEditor port={doc.port} review={review} names={['command.agent.send', 'contract.agent.invoke']} />);
  close = () => (root.unmount(), host.remove());
  await expect.poll(() => host.querySelector('.dd-seq-surface')).not.toBeNull();
};

beforeEach(() => open([{ text: '사람 → 화면 : 가' }, { text: '화면 → 에이전트 : 나' }, { text: '에이전트 → 화면 : 다' }]));
afterEach(() => close());

const row = (label: string) => [...document.querySelectorAll<HTMLElement>('[data-row-id]')].find((one) => one.textContent?.includes(label))!;
/** 화살표의 선과 글이 있는 곳 */
const grab = (label: string) => row(label).querySelector('.dd-seq-grab')!;
const center = (element: Element) => {
  const box = element.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const fire = (target: EventTarget, type: string, at: { x: number; y: number }, extra: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: at.x, clientY: at.y, ...extra }));
const drag = (target: Element, from: { x: number; y: number }, to: { x: number; y: number }) => {
  fire(target, 'pointerdown', from);
  fire(window, 'pointermove', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
  fire(window, 'pointermove', to);
  fire(window, 'pointerup', to);
};
const press = (label: string, extra: PointerEventInit = {}) => {
  const at = center(row(label));
  fire(row(label), 'pointerdown', at, extra);
  fire(window, 'pointerup', at, extra);
};
const button = (name: string) => [...document.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') ?? one.textContent?.trim()) === name)!;
const lane = (name: string) => [...document.querySelectorAll('.dd-seq-lane')].find((one) => one.textContent === name)!;

it('끌어서 순서를 바꾸고 되돌린다', async () => {
  const last = row('다').getBoundingClientRect();
  drag(grab('가'), center(grab('가')), { x: center(grab('가')).x, y: last.bottom });
  expect(doc.steps()).toEqual(['화면 → 에이전트 : 나', '에이전트 → 화면 : 다', '사람 → 화면 : 가']);
  await userEvent.click(button('되돌리기'));
  expect(doc.steps()[0]).toBe('사람 → 화면 : 가');
});

it('Esc를 누르면 끌던 것을 그만둔다', () => {
  fire(grab('가'), 'pointerdown', center(grab('가')));
  fire(window, 'pointermove', { x: 300, y: 700 });
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  fire(window, 'pointerup', { x: 300, y: 700 });
  expect(doc.steps()[0]).toBe('사람 → 화면 : 가');
});

it('줄 사이에서 세로줄 사이를 끌어 화살표를 끼우고 바로 이름을 쓴다', async () => {
  const dot = document.querySelectorAll('.dd-seq-gap')[1]!.querySelector('[data-lane="에이전트"]')!;
  drag(dot, center(dot), { ...center(lane('사람')), y: center(dot).y });
  await expect.poll(() => document.activeElement?.classList.contains('dd-seq-inline')).toBe(true);
  await userEvent.keyboard('끼운 것{Enter}');
  expect(doc.steps()).toEqual(['사람 → 화면 : 가', '에이전트 → 사람 : 끼운 것', '화면 → 에이전트 : 나', '에이전트 → 화면 : 다']);
});

it('화살표의 끝을 다른 세로줄로 옮긴다', async () => {
  press('가');
  await expect.poll(() => document.querySelector('[data-end="to"]')).not.toBeNull();
  const end = document.querySelector('[data-end="to"]')!;
  drag(end, center(end), { ...center(lane('에이전트')), y: center(end).y });
  expect(doc.steps()[0]).toBe('사람 → 에이전트 : 가');
});

it('여러 개를 골라 묶고, 빼고 보고, 푼다', async () => {
  press('나');
  await expect.poll(() => row('나').getAttribute('aria-selected')).toBe('true');
  press('다', { shiftKey: true });
  await expect.poll(() => button('묶기')).toBeTruthy();
  await userEvent.click(button('묶기'));
  await expect.poll(() => document.activeElement?.classList.contains('dd-seq-inline')).toBe(true);
  await userEvent.keyboard('실험{Enter}');
  expect(doc.steps()).toEqual(['사람 → 화면 : 가', '[실험]', '  화면 → 에이전트 : 나', '  에이전트 → 화면 : 다']);

  await userEvent.click(button('실험 빼고 보기'));
  await expect.poll(() => document.querySelectorAll('[data-row-id]').length).toBe(2);
  await userEvent.click(button('실험 다시 넣기'));
  await expect.poll(() => document.querySelectorAll('[data-row-id]').length).toBe(4);

  await userEvent.click(button('묶음 풀기'));
  expect(doc.steps()).toEqual(['사람 → 화면 : 가', '화면 → 에이전트 : 나', '에이전트 → 화면 : 다']);
});

it('자판으로 고르고, 옮기고, 지운다', async () => {
  document.querySelector<HTMLElement>('.dd-seq-surface')!.focus();
  await userEvent.keyboard('{ArrowDown}{Alt>}{ArrowDown}{/Alt}');
  expect(doc.steps()).toEqual(['화면 → 에이전트 : 나', '사람 → 화면 : 가', '에이전트 → 화면 : 다']);
  await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
  expect(doc.steps()[0]).toBe('사람 → 화면 : 가');
  await userEvent.keyboard('{Delete}');
  expect(doc.steps()).toHaveLength(2);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(doc.steps()).toHaveLength(3);
});

it('세로줄을 두 번 눌러 이름을 바꾸고, 끌어서 옮긴다', async () => {
  await userEvent.dblClick(lane('화면'));
  await expect.poll(() => document.activeElement?.classList.contains('dd-seq-inline')).toBe(true);
  await userEvent.keyboard('브라우저{Enter}');
  expect(doc.steps()).toEqual(['사람 → 브라우저 : 가', '브라우저 → 에이전트 : 나', '에이전트 → 브라우저 : 다']);
  await expect.poll(() => lane('브라우저')).toBeTruthy();
  drag(lane('사람'), center(lane('사람')), center(lane('에이전트')));
  expect(doc.lanes()).toEqual(['브라우저', '에이전트', '사람']);
});

it('이름과 메모를 적고, 스펙에 없는 이름을 알린다', async () => {
  press('나');
  const input = () => document.querySelector<HTMLInputElement>('[aria-label="contract나 command"]')!;
  await expect.poll(input).not.toBeNull();
  await userEvent.fill(input(), 'contract.agent.inv');
  await userEvent.click(document.querySelector('[role=option].dd-combobox-item')!);
  expect(doc.steps()[1]).toBe('화면 → 에이전트 : 나 `contract.agent.invoke`');

  await userEvent.fill(input(), 'contract.agent.nope');
  await userEvent.click(document.querySelector('[aria-label="메모"]')!);
  await expect.poll(() => document.querySelector('.dd-seq-warning')).not.toBeNull();
  expect(row('나').querySelector('[data-unknown]')).not.toBeNull();
});

it('맨 윗줄의 점과 +가 세로줄 이름 칸에 가리지 않는다', async () => {
  for (const steps of [[], [{ text: '사람 → 화면 : 가' }]]) {
    await open(steps);
    const header = document.querySelector('.dd-seq-lanes')!.getBoundingClientRect().bottom;
    for (const one of document.querySelector('.dd-seq-gap')!.children) expect(one.getBoundingClientRect().top).toBeGreaterThanOrEqual(header);
  }
});

const placer = () => document.querySelector<HTMLElement>('.dd-seq-placer');
const startPlacing = async (gap: number) => {
  (document.querySelectorAll('.dd-seq-gap')[gap]!.querySelector('button') as HTMLElement).click();
  await expect.poll(() => document.activeElement === placer() && placer() !== null).toBe(true);
};
const step = () => document.querySelector('.dd-seq-place-handle')?.getAttribute('data-step');
const overLane = (name: string) => ({ x: center(lane(name)).x, y: center(document.querySelector('.dd-seq-place-row')!).y });

it('+를 누르면 줄을 비우고, 보내는 곳과 받는 곳을 차례로 눌러 끼운다', async () => {
  const before = row('나').getBoundingClientRect().top;
  await startPlacing(1);
  expect(row('나').getBoundingClientRect().top).toBeGreaterThan(before);
  expect(doc.steps()).toHaveLength(3);

  fire(placer()!, 'pointermove', overLane('에이전트'));
  fire(placer()!, 'pointerdown', overLane('에이전트'));
  fire(placer()!, 'pointerup', overLane('에이전트'));
  await expect.poll(step).toBe('to');
  fire(placer()!, 'pointermove', overLane('사람'));
  await expect.poll(() => document.querySelector('.dd-seq-place-hint')?.textContent).toBe('받는 곳 에이전트 → 사람');
  fire(placer()!, 'pointerdown', overLane('사람'));
  fire(placer()!, 'pointerup', overLane('사람'));
  await expect.poll(() => document.activeElement?.classList.contains('dd-seq-inline')).toBe(true);
  expect(doc.steps()[1]).toBe('에이전트 → 사람 : 새 단계');
});

it('보내는 곳에서 받는 곳까지 한 번에 끌어도 끼운다', async () => {
  await startPlacing(0);
  fire(placer()!, 'pointerdown', overLane('화면'));
  await expect.poll(step).toBe('to');
  fire(placer()!, 'pointermove', overLane('에이전트'));
  fire(placer()!, 'pointerup', overLane('에이전트'));
  await expect.poll(() => doc.steps()[0]).toBe('화면 → 에이전트 : 새 단계');
});

it('자판으로 양 끝을 고르고, Esc로 한 걸음씩 물러난다', async () => {
  await startPlacing(1);
  await userEvent.keyboard('{ArrowLeft}{Enter}');
  await expect.poll(step).toBe('to');
  await userEvent.keyboard('{Escape}');
  await expect.poll(step).toBe('from');
  await userEvent.keyboard('{Enter}{ArrowRight}{ArrowRight}{Enter}');
  await expect.poll(() => doc.steps()[1]).toBe('사람 → 에이전트 : 새 단계');

  await userEvent.keyboard('{Escape}');
  await startPlacing(0);
  await userEvent.keyboard('{Escape}');
  await expect.poll(placer).toBeNull();
  expect(doc.steps()).toHaveLength(4);
});

it('+에 마우스를 올리면 생길 화살표를 미리 보인다', async () => {
  const button = document.querySelectorAll('.dd-seq-gap')[1]!.querySelector('button')!;
  await userEvent.hover(button);
  await expect.poll(() => document.querySelector('.dd-seq-hint path')).not.toBeNull();
  await userEvent.unhover(button);
  await expect.poll(() => document.querySelector('.dd-seq-hint')).toBeNull();
});

const move = (at: { x: number; y: number }) => fire(window, 'pointermove', at);
const chosen = () => [...document.querySelectorAll('[data-row-id][aria-selected=true]')].map((one) => one.querySelector('.dd-seq-label')?.textContent);
const item = (name: string) => [...document.querySelectorAll<HTMLElement>('[role=menuitem], [role=menuitemcheckbox]')].find((one) => one.textContent?.startsWith(name));
const menuOn = async (target: Element, name: string) => {
  await userEvent.click(target, { button: 'right' });
  await expect.poll(() => item(name)).toBeTruthy();
};

it('줄을 끌면 따라오고, 나머지가 비켜 놓일 자리를 보인다', async () => {
  const from = center(grab('가'));
  const [was, next] = [row('가').getBoundingClientRect().top, row('나').getBoundingClientRect().top];
  fire(grab('가'), 'pointerdown', from);
  move({ x: from.x, y: from.y + 62 });
  await expect.poll(() => row('가').getBoundingClientRect().top - was).toBeCloseTo(62, 0);
  await expect.poll(() => row('나').getBoundingClientRect().top).toBeCloseTo(was, 0);
  expect(document.querySelector('.dd-seq-slot')!.getBoundingClientRect().top).toBeCloseTo(next, 0);
  fire(window, 'pointerup', { x: from.x, y: from.y + 62 });
  expect(doc.steps()[1]).toBe('사람 → 화면 : 가');
});

it('화살표를 옆으로 끌면 양 끝이 함께 옮겨 가고, 그림 밖으로는 나가지 않는다', () => {
  const from = center(grab('가'));
  drag(grab('가'), from, { x: from.x + 212, y: from.y + 5 });
  expect(doc.steps()[0]).toBe('화면 → 에이전트 : 가');
  drag(grab('나'), center(grab('나')), { x: from.x + 900, y: center(grab('나')).y });
  expect(doc.steps()[1]).toBe('화면 → 에이전트 : 나');
});

it('끝점은 마우스를 따라오고, 반대편을 지나면 방향이 뒤집힌다', async () => {
  const end = row('나').querySelector('[data-end=to]')!;
  const at = center(end);
  fire(end, 'pointerdown', at);
  // 두 세로줄의 가운데쯤이면 달라붙지 않고 마우스에 있다
  move({ x: at.x - 90, y: at.y });
  await expect.poll(() => center(row('나').querySelector('[data-end=to]')!).x).toBeCloseTo(at.x - 90, 0);
  move({ x: center(lane('사람')).x + 5, y: at.y });
  await expect.poll(() => document.querySelector('.dd-seq-place-hint')?.textContent).toBe('화면 → 사람');
  expect(lane('사람').hasAttribute('data-active')).toBe(true);
  fire(window, 'pointerup', { x: center(lane('사람')).x + 5, y: at.y });
  expect(doc.steps()[1]).toBe('화면 → 사람 : 나');
});

it('자기에게 돌아오는 화살표도 끝을 끌어 편다', async () => {
  await open([{ text: '화면 → 화면 : 가' }]);
  const end = row('가').querySelector('[data-end=to]')!;
  drag(end, center(end), { x: center(lane('에이전트')).x, y: center(end).y });
  expect(doc.steps()).toEqual(['화면 → 에이전트 : 가']);
});

it('빈 곳을 끌면 상자에 걸린 것을 모두 고르고, 함께 옮긴다', async () => {
  const surface = document.querySelector('.dd-seq-surface')!;
  const right = center(lane('에이전트')).x + 60;
  const bottom = surface.getBoundingClientRect().bottom - 5;
  fire(surface, 'pointerdown', { x: right, y: bottom });
  move({ x: center(lane('화면')).x + 20, y: center(grab('나')).y });
  await expect.poll(() => document.querySelector('.dd-seq-marquee')).not.toBeNull();
  await expect.poll(chosen).toEqual(['나', '다']);
  fire(window, 'pointerup', { x: right, y: bottom });
  await expect.poll(() => document.querySelector('.dd-seq-marquee')).toBeNull();
  expect(chosen()).toEqual(['나', '다']);

  drag(grab('나'), center(grab('나')), { x: center(grab('나')).x, y: row('가').getBoundingClientRect().top });
  expect(doc.steps()).toEqual(['화면 → 에이전트 : 나', '에이전트 → 화면 : 다', '사람 → 화면 : 가']);
});

it('줄에서 화살표가 없는 곳을 끌어도 상자가 되고, Ctrl을 누르면 더한다', async () => {
  press('다');
  await expect.poll(chosen).toEqual(['다']);
  const from = { x: center(lane('에이전트')).x + 40, y: center(grab('가')).y };
  fire(row('가'), 'pointerdown', from, { ctrlKey: true });
  move({ x: center(lane('사람')).x + 30, y: from.y + 4 });
  await expect.poll(chosen).toEqual(['가', '다']);
  fire(window, 'pointerup', from);
  expect(doc.steps()).toHaveLength(3);
});

it('메뉴에서 방향을 뒤집고, 고른 것이 여럿이면 한꺼번에 뒤집는다', async () => {
  await menuOn(grab('가'), '방향 뒤집기');
  await userEvent.click(item('방향 뒤집기')!);
  expect(doc.steps()[0]).toBe('화면 → 사람 : 가');
  await expect.poll(() => item('방향 뒤집기')).toBeUndefined();

  press('나', { shiftKey: true });
  await expect.poll(chosen).toEqual(['가', '나']);
  await userEvent.keyboard('r');
  expect(doc.steps()).toEqual(['사람 → 화면 : 가', '에이전트 → 화면 : 나', '에이전트 → 화면 : 다']);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(doc.steps()[1]).toBe('화면 → 에이전트 : 나');
});

it('메뉴에서 고른 이름 고치기와 끼우기는 메뉴가 닫힌 뒤에도 초점을 지킨다', async () => {
  await menuOn(grab('나'), '이름 고치기');
  await userEvent.click(item('이름 고치기')!);
  await expect.poll(() => document.activeElement?.classList.contains('dd-seq-inline')).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await userEvent.keyboard('고친 것{Enter}');
  expect(doc.steps()[1]).toBe('화면 → 에이전트 : 고친 것');

  await menuOn(grab('고친 것'), '위에 단계 끼우기');
  await userEvent.click(item('위에 단계 끼우기')!);
  await expect.poll(() => placer() !== null && document.activeElement === placer()).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await userEvent.keyboard('{Enter}{Enter}');
  await expect.poll(() => doc.steps()[1]).toMatch(/새 단계$/);
});

it('메뉴에서 받는 곳을 고르고, 세로줄을 옮긴다', async () => {
  await menuOn(grab('가'), '받는 곳');
  await userEvent.hover(item('받는 곳')!);
  await expect.poll(() => item('에이전트')).toBeTruthy();
  await userEvent.click(item('에이전트')!);
  expect(doc.steps()[0]).toBe('사람 → 에이전트 : 가');
  await expect.poll(() => item('받는 곳')).toBeUndefined();

  await menuOn(lane('화면'), '왼쪽으로');
  await userEvent.click(item('왼쪽으로')!);
  expect(doc.lanes()).toEqual(['화면', '사람', '에이전트']);
});

it('복제하면 이름과 메모까지 따라온다', async () => {
  doc.port.apply([{ op: 'set_note', id: row('나').dataset.rowId!, note: '지킬 것' }]);
  press('나');
  await expect.poll(chosen).toEqual(['나']);
  document.querySelector<HTMLElement>('.dd-seq-surface')!.focus();
  await userEvent.keyboard('{Control>}d{/Control}');
  expect(doc.steps()[2]).toBe('화면 → 에이전트 : 나');
  expect(doc.port.getRoots()[1]!.children[2]!.note).toBe('지킬 것');
});

it('버전을 남기고 고치면 달라진 곳을 보이고, 지난 버전은 보기만 한다', async () => {
  const before = doc.steps();
  await userEvent.click(button('v1 남기고 v2 시작'));
  await expect.poll(() => document.querySelectorAll('.dd-seq-version').length).toBe(2);
  expect(document.querySelectorAll('.dd-seq-changed')).toHaveLength(0);

  await userEvent.dblClick(row('가').querySelector('.dd-seq-label')!);
  await expect.poll(() => document.activeElement?.classList.contains('dd-seq-inline')).toBe(true);
  await userEvent.keyboard('풀어 쓴 가{Enter}');
  await expect.poll(() => row('풀어 쓴 가')?.dataset.changed).toBe('changed');
  await expect.poll(() => document.querySelector('.dd-seq-before')?.textContent).toContain('이름 : 가');

  await userEvent.keyboard('{Escape}');
  await expect.poll(() => document.querySelectorAll('.dd-seq-version').length).toBe(2);
  await userEvent.click(document.querySelectorAll('.dd-seq-version')[1]!);
  await expect.poll(() => row('풀어 쓴 가')).toBeUndefined();
  const now = doc.steps();
  drag(grab('가'), center(grab('가')), { x: center(grab('가')).x, y: center(grab('다')).y + 40 });
  await userEvent.keyboard('{Delete}');
  expect(document.querySelectorAll('.dd-seq-gap')).toHaveLength(0);
  expect(document.querySelectorAll('[data-row-id]')).toHaveLength(before.length);
  expect(doc.steps()).toEqual(now);
  await userEvent.click(button('지금 버전으로'));
  await expect.poll(() => row('풀어 쓴 가')).toBeTruthy();
});

it('바뀐 단계를 수락하면 표시가 사라지고, 또 고치면 다시 묻고, 거절하면 돌아간다', async () => {
  await userEvent.click(button('v1 남기고 v2 시작'));
  const items = doc.port.getRoots()[1]!.children;
  doc.port.apply([
    { op: 'replace', id: items[0]!.id, text: '사람 → 화면 : 가가' },
    { op: 'delete', id: items[1]!.id },
  ]);
  await expect.poll(() => row('가가')?.dataset.changed).toBe('changed');
  await userEvent.click(button('가가 수락'));
  await expect.poll(() => row('가가').dataset.changed).toBeUndefined();
  expect(accepted).toHaveLength(1);
  expect(document.querySelector('.dd-seq-settled [aria-expanded]')?.textContent).toBe('수락한 것 1개');

  doc.port.apply([{ op: 'replace', id: items[0]!.id, text: '사람 → 화면 : 가가가' }]);
  await expect.poll(() => row('가가가')?.dataset.changed).toBe('changed');
  await userEvent.click(button('나 거절'));
  await expect.poll(() => row('나')).toBeTruthy();
  await userEvent.click(button('가가가 거절'));
  await expect.poll(() => doc.steps()).toEqual(['사람 → 화면 : 가', '화면 → 에이전트 : 나', '에이전트 → 화면 : 다']);
  await expect.poll(() => document.querySelectorAll('.dd-seq-change').length).toBe(0);
});

it('지난 버전으로 되돌리면 지금 모습을 먼저 남긴다', async () => {
  await userEvent.click(button('v1 남기고 v2 시작'));
  const before = doc.steps();
  doc.port.apply([{ op: 'delete', id: doc.port.getRoots()[1]!.children[0]!.id }]);
  await expect.poll(() => document.querySelectorAll('.dd-seq-change').length).toBe(1);
  await userEvent.click(document.querySelectorAll('.dd-seq-version')[1]!);
  await expect.poll(() => button('v1로 되돌리기')).toBeTruthy();
  await userEvent.click(button('v1로 되돌리기'));
  await expect.poll(() => doc.steps()).toEqual(before);
  await expect.poll(() => [...document.querySelectorAll('.dd-seq-version strong')].map((one) => one.textContent)).toEqual(['v3', 'v2', 'v1']);
  expect(document.querySelector('.dd-seq-version')?.textContent).toContain('v1로 되돌림');
  await userEvent.click(button('되돌리기'));
  expect(doc.steps()).toEqual(before.slice(1));
});

it('단계를 보다가 목록으로 돌아오면 보던 자리에서 이어 본다', async () => {
  await userEvent.click(button('v1 남기고 v2 시작'));
  const steps = doc.port.getRoots()[1]!;
  doc.port.apply([{ op: 'insert_after', targetId: steps.id, inside: true, items: Array.from({ length: 20 }, (_, i) => ({ text: `사람 → 화면 : 새것 ${i}.` })) }]);
  await expect.poll(() => document.querySelectorAll('.dd-seq-change').length).toBe(20);
  const panel = () => document.querySelector('.dd-seq-inspector')!;
  panel().scrollTop = 300;
  await expect.poll(() => panel().scrollTop).toBe(300);
  await new Promise(requestAnimationFrame);
  document.querySelectorAll<HTMLElement>('.dd-seq-change > button')[9]!.click();
  await expect.poll(() => button('목록으로')).toBeTruthy();
  expect(document.querySelector('.dd-seq-version')).toBeNull();
  await userEvent.click(button('목록으로'));
  await expect.poll(() => document.querySelectorAll('.dd-seq-change').length).toBe(20);
  expect(panel().scrollTop).toBe(300);
});

it('뺀 묶음을 수락해도 그 안에서 나온 단계는 따로 정한다', async () => {
  await open([{ text: '[묶음]', children: [{ text: '사람 → 화면 : 가' }, { text: '화면 → 사람 : 나' }] }]);
  await userEvent.click(button('v1 남기고 v2 시작'));
  const [group] = doc.port.getRoots()[1]!.children;
  doc.port.apply([{ op: 'move', ids: group!.children.map((node) => node.id), under: group!.id, inside: false }, { op: 'delete', id: group!.id, recursively: true }]);
  await expect.poll(() => document.querySelectorAll('.dd-seq-change').length).toBe(3);
  await userEvent.click(button('묶음 수락'));
  await expect.poll(() => document.querySelector('.dd-seq-settled [aria-expanded]')?.textContent).toBe('수락한 것 1개');
  expect(document.querySelectorAll('.dd-seq-changed')).toHaveLength(2);
});

it('단계 사이의 메모 단추를 누르면 그 자리에 메모를 바로 쓴다', async () => {
  await userEvent.click(document.querySelectorAll('[aria-label="여기에 메모 넣기"]')[1]!);
  const input = document.querySelector<HTMLInputElement>('.dd-seq-comment .dd-seq-inline')!;
  expect(document.activeElement).toBe(input);
  await userEvent.keyboard('여기서 막히면 다시 생각한다{Enter}');
  expect(doc.steps()).toEqual(['사람 → 화면 : 가', '여기서 막히면 다시 생각한다', '화면 → 에이전트 : 나', '에이전트 → 화면 : 다']);
});

it('묶음 이름에 따라 반복과 고르기를 다르게 그리고, 고칠 때는 적은 그대로 보인다', async () => {
  await open([{ text: '[반복 : 다 됐다고 볼 때까지]', children: [{ text: '[고르기]', children: [{ text: '사람 → 화면 : 가' }] }] }, { text: '[반복문 설명]', children: [] }]);
  expect([...document.querySelectorAll<HTMLElement>('.dd-seq-box')].map((box) => box.dataset.frame)).toEqual(['loop', 'choice', undefined]);
  expect(row('다 됐다고').querySelector('.dd-seq-frame')!.textContent).toBe('반복');
  await userEvent.dblClick(row('다 됐다고').querySelector('.dd-seq-label')!);
  expect(document.querySelector<HTMLInputElement>('.dd-seq-inline')!.value).toBe('반복 : 다 됐다고 볼 때까지');
});

it('맨 오른쪽 세로줄이 자기에게 보내는 글도 그림 안에 다 보인다', async () => {
  await open([{ text: '에이전트 → 에이전트 : 읽은 문서와 그때의 버전을 기억하기' }]);
  const label = document.querySelector('.dd-seq-label')!;
  expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(document.querySelector('.dd-seq-surface')!.getBoundingClientRect().right);
  expect(label.scrollHeight).toBeLessThanOrEqual(label.clientHeight + 1);
});

it('목록에 마우스를 올리면 그림에서 그 자리를 밝히고, 안 보이는 곳이면 데려간다', async () => {
  await userEvent.click(button('v1 남기고 v2 시작'));
  const steps = doc.port.getRoots()[1]!;
  doc.port.apply([{ op: 'insert_after', targetId: steps.id, inside: true, items: [...Array.from({ length: 20 }, (_, i) => ({ text: `사람 → 화면 : 새것 ${i}.` })), { text: '[끝 묶음]' }] }]);
  await expect.poll(() => document.querySelectorAll('.dd-seq-change').length).toBe(21);
  const pointed = () => [...document.querySelectorAll('.dd-seq-row[data-pointed]')].map((one) => one.getAttribute('aria-label'));
  const change = (label: string) => [...document.querySelectorAll('.dd-seq-change')].find((one) => one.textContent!.includes(label))!;
  const scroll = document.querySelector('.dd-seq-scroll')!;

  await userEvent.hover(change('새것 1.'));
  await expect.poll(pointed).toEqual(['사람에서 화면로, 새것 1.']);
  await new Promise((done) => setTimeout(done, 300));
  expect(scroll.scrollTop).toBe(0);

  await userEvent.hover(change('끝 묶음'));
  await expect.poll(pointed).toEqual(['끝 묶음']);
  expect(document.querySelector('.dd-seq-box[data-pointed]')).not.toBeNull();
  await expect.poll(() => row('끝 묶음').getBoundingClientRect().bottom <= scroll.getBoundingClientRect().bottom).toBe(true);

  // 수락해서 목록의 줄이 사라져도 표시가 남지 않는다
  await userEvent.click(button('끝 묶음 수락'));
  await userEvent.hover(button('되돌리기'));
  await expect.poll(pointed).toEqual([]);
});
