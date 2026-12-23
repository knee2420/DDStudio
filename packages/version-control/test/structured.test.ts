import { expect, it } from 'vitest';
import type { OutlineNode } from '../src/index';
import { reviewOne, seeded } from './helpers';

const node = (id: string, children: OutlineNode[] = [], more: Partial<OutlineNode> = {}): OutlineNode => ({ id, text: `글 ${id}`, children, isFolded: false, nodeType: 'bullet', isCompleted: false, ...more });
const doc = (rootNodes: OutlineNode[], title = '제목') => JSON.stringify({ version: '1.0.0', title, rootNodes }, null, 2);
const outline = (before: OutlineNode[], after: OutlineNode[]) => {
  const result = reviewOne('a.outline', doc(before), doc(after));
  return { ...result, undoTree: (...ids: string[]) => tree(JSON.parse(result.undo(...ids)).rootNodes) };
};
const tree = (nodes: OutlineNode[]): unknown[] => nodes.map(({ id, children = [] }) => (children.length ? [id, tree(children)] : id));

it('맨 앞에 하나를 넣어도 나머지는 옮긴 것이 아니다', () => {
  const siblings = [...'abcdefghij'].map((id) => node(id));
  const { changes } = outline(siblings, [node('new'), ...siblings]);
  expect(changes).toEqual([expect.objectContaining({ id: 'node:new', kind: 'added' })]);
});

it('하나만 자리를 옮기면 그것만 이동이고, 되돌리면 제자리로 간다', () => {
  const { changes, undoTree } = outline([...'abcd'].map((id) => node(id)), [...'bcda'].map((id) => node(id)));
  expect(changes.map(({ id, kind }) => [id, kind])).toEqual([['node:a', 'moved']]);
  expect(undoTree('node:a')).toEqual(['a', 'b', 'c', 'd']);
});

it('접거나 고친 시각만 바뀐 것은 내용 변경으로 세지 않는다', () => {
  const { changes, undo } = outline([node('a')], [node('a', [], { isFolded: true, updatedAt: 5 })]);
  expect(changes.map((change) => change.kind)).toEqual(['format']);
  expect(undo('format')).toBe(doc([node('a')]));
});

it('알지 못하는 필드의 변경도 놓치지 않고, 되돌리면 되살린다', () => {
  const { changes, undo } = outline([node('a', [], { note: { memo: '옛' } })], [node('a', [], { note: { memo: '새' } })]);
  expect(changes.map((change) => change.kind)).toEqual(['modified']);
  expect(JSON.parse(undo('node:a')).rootNodes[0].note).toEqual({ memo: '옛' });
});

it('얽힌 변경은 함께 정한다', () => {
  const { session } = outline([node('p', [node('c')])], [node('new', [node('inner')])]);
  const decisions = () => Object.fromEntries(session.getState().decisions.get('a.outline') ?? []);
  session.decide('a.outline', ['node:new'], 'rejected');
  expect(decisions()).toEqual({ 'node:new': 'rejected', 'node:inner': 'rejected' });
  session.decide('a.outline', ['node:inner'], 'accepted');
  expect(decisions()).toEqual({ 'node:new': 'accepted', 'node:inner': 'accepted' });
  session.decide('a.outline', ['node:c'], 'rejected');
  expect(decisions()).toMatchObject({ 'node:c': 'rejected', 'node:p': 'rejected' });
  session.decide('a.outline', ['node:c'], null);
  session.undo();
  expect(decisions()).toMatchObject({ 'node:c': 'rejected', 'node:p': 'rejected' });
});

it('무엇을 되돌려도 노드가 사라지거나 서로의 안에 갇히지 않는다', () => {
  for (let seed = 1; seed <= 500; seed += 1) {
    const random = seeded(seed);
    const build = (ids: string[]) => {
      const roots: OutlineNode[] = [];
      const made: OutlineNode[] = [];
      for (const id of ids) {
        const next = node(id, [], random.chance(0.15) ? { text: `고친 ${id}` } : {});
        const home = made.length && random.chance(0.7) ? made[random.below(made.length)]!.children! : roots;
        home.splice(random.below(home.length + 1), 0, next);
        made.push(next);
      }
      return roots;
    };
    const shuffled = (ids: string[]) => ids.map((id) => [id, random.below(1000)] as const).sort((a, b) => a[1] - b[1]).map(([id]) => id);
    const before = [...'abcdefgh'].slice(0, 2 + random.below(7));
    const after = shuffled([...before.filter(() => !random.chance(0.25)), ...(random.chance(0.5) ? ['x', 'y'] : [])]);
    const [old, now] = [build(before), build(after)];
    if (doc(old) === doc(now)) continue;
    const { session, review, changes, undo } = outline(old, now);
    for (let n = 0; n < 4 && changes.length; n += 1) session.decide('a.outline', [changes[random.below(changes.length)]!.id], random.chance(0.7) ? 'rejected' : random.chance(0.5) ? 'accepted' : null);
    const rejected = [...(session.getState().decisions.get('a.outline') ?? [])].filter(([, decision]) => decision === 'rejected').map(([id]) => id);
    const found: string[] = [];
    const visit = (nodes: OutlineNode[]) => nodes.forEach((item) => (found.push(item.id), visit(item.children ?? [])));
    visit(JSON.parse(undo(...rejected)).rootNodes);
    const kind = new Map(review.changes.map((change) => [change.id, change.kind]));
    const expected = [...new Set([...before, ...after])].filter((id) => (rejected.includes(`node:${id}`) ? kind.get(`node:${id}`) !== 'added' : after.includes(id)));
    expect(found.sort(), `씨앗 ${seed}`).toEqual(expected.sort());
    expect(undo(...changes.map((change) => change.id))).toBe(review.before);
  }
});

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

it('JSON 배열 맨 앞에 하나를 넣으면 추가 하나다', () => {
  const { changes, undo } = reviewOne('a.json', json({ a: ['x', 'y', 'z'] }), json({ a: ['n', 'x', 'y', 'z'] }));
  expect(changes).toEqual([expect.objectContaining({ kind: 'added', label: 'a[0]' })]);
  expect(undo(changes[0]!.id)).toBe(json({ a: ['x', 'y', 'z'] }));
});

it('id가 있는 배열은 순서가 밀려도 같은 항목끼리 견준다', () => {
  const { changes, undo } = reviewOne('a.json', json({ panels: [{ id: 'left', width: 250 }] }), json({ panels: [{ id: 'top', width: 1 }, { id: 'left', width: 300 }], theme: 'dark' }));
  expect(changes.map(({ kind, label }) => [kind, label])).toEqual([['added', 'panels[0]'], ['modified', 'panels[1].width'], ['added', 'theme']]);
  expect(undo(changes[1]!.id)).toBe(json({ panels: [{ id: 'top', width: 1 }, { id: 'left', width: 250 }], theme: 'dark' }));
});

it('손으로 줄을 맞춘 JSON은 줄로 견주어 모양을 지킨다', () => {
  const { review, changes, undo } = reviewOne('a.json', '{ "a": [1, 2],\n  "b": 1,\n  "c": 1 }\n', '{ "a": [1, 2],\n  "b": 2,\n  "c": 1 }\n');
  expect(review.body.type).toBe('text');
  expect(undo(changes[0]!.id)).toBe('{ "a": [1, 2],\n  "b": 1,\n  "c": 1 }\n');
});
