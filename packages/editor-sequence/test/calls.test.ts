import { expect, it } from 'vitest';
import { callersOf, findSource, isCallable, linkCalls, newCall, pointCall, readCalls, withBorrowedLanes, writeLines } from '../src/core/calls';
import { layoutItems } from '../src/core/layout';
import { formatCall, parseCall } from '../src/core/read';
import { compareVersions, readSequence, readVersions, rewrite, startVersion, type NewNode, type Sequence } from '../src/index';
import { compare, libraryFile, openSequence } from './support';

const vault = libraryFile('vault', 'Vault에서 찾기', [{ text: '화면 → 저장소 : 찾기' }], { give: '찾을 말', take: '글' }, ['화면', '저장소']);
const run = libraryFile('run', '일 시키기', [{ text: '사람 → 화면 : 시키기' }, { text: '[부르기 : Vault에서 찾기] `vault`' }], { give: '시킬 말', take: '결과' });
const files = [vault, run];
const open = (...steps: NewNode[]) => {
  const doc = openSequence(['사람', '화면'], steps);
  const sequence = () => readSequence(doc.port.getRoots())!;
  return { ...doc, sequence, call: (index = 0) => sequence().items.filter((item) => item.kind === 'call')[index]! };
};
const see = (sequence: Sequence, opened: string[] = [], list = files) => readCalls(sequence.items, new Set(opened), list, 'own');

it('부르는 줄을 읽고 같은 글로 되쓴다. 이름에 대괄호가 있어도 된다', () => {
  for (const text of ['[부르기 : 찾기] `abc`', '[부르기 : [지정 블록] - [수정]하기] `abc`', '[부르기 : 찾기]']) expect(formatCall(parseCall(text)!)).toBe(text);
  expect(parseCall('[부르기]')).toBeNull();
  const { call } = open({ text: '[부르기 : 찾기]', children: [{ text: '주는 것 : 말' }, { text: '여기서만 : 하나' }, { text: '앞머리 없는 줄' }] });
  expect(call().lines.map(({ field, text }) => [field, text])).toEqual([['give', '말'], ['only', '하나'], ['only', '앞머리 없는 줄']]);
});

it('원문은 번호로 찾고, 번호가 없거나 사라졌으면 이름으로 찾는다', () => {
  expect(findSource({ ref: 'vault', label: '옛 이름' }, files)).toBe(vault);
  expect(findSource({ ref: '', label: '일 시키기' }, files)).toBe(run);
  expect(findSource({ ref: '없어짐', label: '일 시키기' }, files)).toBe(run);
  expect(findSource({ ref: '', label: '없는 이름' }, files)).toBeNull();
  // 이름이 같은 것이 둘이면 짐작하지 않는다. 번호까지 같은 사본이면 이름으로 가린다
  expect(findSource({ ref: '', label: '일 시키기' }, [run, { ...run, id: 'other' }])).toBeNull();
  const copy = { ...vault, name: '사본' };
  expect(findSource({ ref: 'vault', label: '사본' }, [vault, copy])).toBe(copy);
  // 부르는 법을 적지 않은 그림은 이름만으로 부르지 못한다
  const plain = libraryFile('plain', '보통', []);
  expect([isCallable(plain), findSource({ ref: '', label: '보통' }, [plain])]).toEqual([false, null]);
});

it('펼치면 안의 안까지 보이고, 이 그림에 없는 세로줄을 빌려 온다', () => {
  const doc = open({ text: '[부르기 : 일 시키기] `run`' }, { text: '사람 → 화면 : 끝' });
  const id = doc.call().id;
  expect(see(doc.sequence()).get(id)).toMatchObject({ file: run, items: null, isLoop: false, lanes: ['사람', '화면', '저장소'] });
  const inner = see(doc.sequence(), [id]).get(id)!.items!.find((item) => item.kind === 'call')!;
  const calls = see(doc.sequence(), [id, inner.id]);
  expect(calls.get(inner.id)!.items!.map((item) => item.label)).toEqual(['찾기']);
  expect(withBorrowedLanes(doc.sequence(), calls).lanes.map(({ name, isBorrowed }) => [name, isBorrowed])).toEqual([['사람', undefined], ['화면', undefined], ['저장소', true]]);

  const { items, stepsId } = doc.sequence();
  const [shut, wide] = [layoutItems(items, stepsId), layoutItems(items, stepsId, 0, undefined, calls)];
  expect(wide.rows.map(({ inside }) => inside)).toEqual([undefined, id, id, id, undefined]);
  expect(new Set(wide.rows.map((row) => row.item.id)).size).toBe(5);
  // 원문에는 끼우지 못한다
  expect(wide.gaps.map(({ afterId }) => afterId)).toEqual(shut.gaps.map(({ afterId }) => afterId));
  expect(wide.rows[0]!.boxHeight).toBeGreaterThan(shut.rows[0]!.height);
});

it('서로를 부르면 끝없이 펼치지 않는다', () => {
  const a = libraryFile('a', '가', [{ text: '[부르기 : 나] `b`' }], { give: '', take: '' });
  const b = libraryFile('b', '나', [{ text: '[부르기 : 가] `a`' }], { give: '', take: '' });
  const doc = open({ text: '[부르기 : 가] `a`' }, { text: '[부르기 : 나] `own`' });
  const id = doc.call().id;
  const inner = see(doc.sequence(), [id], [a, b]).get(id)!.items![0]!.id;
  const calls = see(doc.sequence(), [id, inner, `${inner}/x`], [a, b]);
  const last = calls.get(inner)!.items![0]!.id;
  expect(calls.get(last)).toMatchObject({ isLoop: true, items: null });
});

it('원문이 바뀌면 달라진 것을 알리고, 맞추면 사라진다. 여기서만 다른 것은 남는다', () => {
  const doc = open();
  doc.port.apply([{ op: 'insert_after', targetId: doc.port.getRoots()[1]!.id, inside: true, items: [newCall(vault)] }]);
  expect(doc.steps()).toEqual(['[부르기 : Vault에서 찾기] `vault`', '  주는 것 : 찾을 말', '  받는 것 : 글']);
  doc.port.apply(writeLines(doc.call(), 'only', ['시킨 문서부터', '', '둘째']));
  const changed = libraryFile('vault', '문서 찾기', [], { give: '찾을 말, 범위', take: '글' });
  expect(see(doc.sequence(), [], [changed]).get(doc.call().id)!.drift).toEqual([
    { field: '이름', from: 'Vault에서 찾기', to: '문서 찾기' },
    { field: '주는 것', from: '찾을 말', to: '찾을 말, 범위' },
  ]);
  doc.port.apply(pointCall(doc.call(), changed));
  expect(see(doc.sequence(), [], [changed]).get(doc.call().id)!.drift).toEqual([]);
  expect(doc.steps()).toEqual(['[부르기 : 문서 찾기] `vault`', '  주는 것 : 찾을 말, 범위', '  받는 것 : 글', '  여기서만 : 시킨 문서부터', '  여기서만 : 둘째']);
  doc.port.apply(writeLines(doc.call(), 'only', ['둘째']));
  expect(doc.steps().slice(3)).toEqual(['  여기서만 : 둘째']);
});

it('쓰이는 곳을 찾고, 맞춰야 할 곳을 가린다', () => {
  const old = libraryFile('old', '옛 시나리오', [{ text: '[묶음]', children: [{ text: '[부르기 : Vault에서 찾기]', children: [{ text: '주는 것 : 옛것' }] }] }]);
  const good = libraryFile('good', '새 시나리오', [newCall(vault)]);
  expect(callersOf('vault', [...files, old, good]).map(({ file, isDrifted }) => [file.name, isDrifted])).toEqual([['일 시키기', true], ['옛 시나리오', true], ['새 시나리오', false]]);
});

it('이름만 적힌 부르기에 번호와 주고받는 것을 채우고, 채울 것이 없으면 그대로 둔다', () => {
  let n = 0;
  const link = (roots: Parameters<typeof linkCalls>[0]) => linkCalls(roots, files, () => `new${(n += 1)}`);
  const doc = open({ text: '[묶음]', children: [{ text: '[부르기 : Vault에서 찾기]', children: [{ text: '여기서만 : 하나' }] }] }, { text: '[부르기 : 없는 것]' });
  const roots = link(doc.port.getRoots());
  const call = roots[1]!.children[0]!.children[0]!;
  expect([call.text, ...call.children.map((line) => line.text)]).toEqual(['[부르기 : Vault에서 찾기] `vault`', '주는 것 : 찾을 말', '받는 것 : 글', '여기서만 : 하나']);
  expect(roots[1]!.children[1]!.text).toBe('[부르기 : 없는 것]');
  expect(link(roots)).toBe(roots);
});

it('부르기를 넣거나 고친 것도 버전으로 견주고 되돌린다', () => {
  const doc = open({ text: '사람 → 화면 : 가' }, newCall(vault));
  const diff = () => compareVersions(readVersions(doc.port.getRoots())[1]!.roots!, doc.port.getRoots(), compare)!;
  const before = doc.steps();
  doc.port.apply(startVersion(doc.port.getRoots(), compare));

  doc.port.apply([...pointCall(doc.call(), run), ...writeLines(doc.call(), 'only', ['다르게'])]);
  const { changes } = diff();
  expect(changes.find(({ label }) => label === '일 시키기')!.details.map(({ field }) => field)).toEqual(['이름', '원문']);
  // 딸린 줄이 바뀌어도 그림에서는 부르기를 가리킨다
  expect(new Set(changes.map(({ rowId }) => rowId))).toEqual(new Set([doc.call().id]));
  rewrite(doc.port, diff().undo('all'));
  expect(doc.steps()).toEqual(before);

  // 새로 넣거나 뺀 부르기는 딸린 줄까지 하나로 센다
  doc.port.apply([{ op: 'delete', id: doc.call().id, recursively: true }, { op: 'insert_after', targetId: doc.port.getRoots()[1]!.id, inside: true, items: [newCall(run)] }]);
  expect(diff().changes.map(({ kind, label }) => [kind, label]).sort()).toEqual([['new', '일 시키기'], ['removed', 'Vault에서 찾기']]);
  rewrite(doc.port, diff().undo(diff().changes.map(({ id }) => id)));
  expect(doc.steps()).toEqual(before);
});

it('부르는 법을 고치거나 지운 것도 되돌린다', () => {
  const doc = open({ text: '사람 → 화면 : 가' });
  doc.port.apply([{ op: 'insert_after', targetId: doc.port.getRoots()[1]!.id, items: [{ text: '부르는 법', children: [{ text: '주는 것 : 말' }] }] }]);
  doc.port.apply(startVersion(doc.port.getRoots(), compare));
  const undoAll = () => rewrite(doc.port, compareVersions(readVersions(doc.port.getRoots())[1]!.roots!, doc.port.getRoots(), compare)!.undo('all'));
  const give = () => doc.sequence().uses?.lines.map(({ field, text }) => [field, text]);
  doc.port.apply(writeLines(doc.sequence().uses!, 'give', ['다른 말']));
  undoAll();
  expect(give()).toEqual([['give', '말']]);
  doc.port.apply([{ op: 'delete', id: doc.sequence().uses!.id, recursively: true }]);
  expect(give()).toBeUndefined();
  undoAll();
  expect(give()).toEqual([['give', '말']]);
});
