import { expect, it } from 'vitest';
import { createVersionControl } from 'version-control';
import { createOutlineEditorStore, createOutlineModel, parseInline, parseOutline, serializeOutline, wikilinkQueryAt, type OutlineDocument } from '../src/index';

const read = (text: string): OutlineDocument => {
  const result = parseOutline(text);
  if (!result.success) throw new Error(result.reason);
  return result.document;
};
const file = (fields: object) => JSON.stringify({ version: '1.0.0', id: 'd', title: '문서', rootNodes: [], createdAt: 1, updatedAt: 1, ...fields }, null, 2);

it('버전이나 시각이 없는 파일은 채워서 연다', () => {
  const document = read('{"id":"d","title":"t","rootNodes":[]}');
  expect(Object.keys(document)[0]).toBe('version');
  expect(document).toMatchObject({ version: '1.0.0', createdAt: expect.any(Number), updatedAt: expect.any(Number) });
});

it('깊은 곳의 잘못도 자리를 알려 준다', () => {
  const broken = file({ rootNodes: [{ id: 'a', text: 'a', children: [{ id: 'b', text: 1, children: [] }] }] });
  expect(parseOutline(broken)).toEqual({ success: false, reason: 'not-an-outline', path: 'rootNodes.0.children.0.text' });
  expect(parseOutline(file({ rootNodes: [{ id: 'a', text: 'a', children: [], nodeType: 'table' }] }))).toMatchObject({ success: false });
  expect(parseOutline('null')).toMatchObject({ success: false, reason: 'not-an-outline' });
});

it('편집해도 노드의 모르는 칸이 남고, 되돌리면 원래 불릿과 같다', () => {
  const model = createOutlineModel(read(file({ rootNodes: [{ 색: '빨강', id: 'a', text: 'a', children: [] }] })));
  const original = model.getDocument().rootNodes;
  let changes = 0;
  model.subscribe(() => void (changes += 1));
  const store = createOutlineEditorStore(model);
  store.getState().updateText('a', '고침');
  expect(model.getDocument().rootNodes).toEqual([expect.objectContaining({ 색: '빨강', text: '고침' })]);
  store.getState().undo();
  expect(model.getDocument().rootNodes).toEqual(original);
  expect(changes).toBe(2);
});

it('한 문서를 두 화면이 함께 쓴다', () => {
  const model = createOutlineModel(read(file({ rootNodes: [{ id: 'a', text: 'a', children: [] }] })));
  const [left, right] = [createOutlineEditorStore(model), createOutlineEditorStore(model)];
  left.getState().updateText('a', '왼쪽');
  right.getState().insertAfter('a', '오른쪽');
  expect(model.getDocument().rootNodes.map(({ text }) => text)).toEqual(['왼쪽', '오른쪽']);
  // 다른 화면이 고친 뒤에는 옛 내용으로 덮어쓰지 않는다
  expect(left.getState().undo()).toBe(false);
});

it('version-control이 우리가 쓴 파일을 불릿마다 비교하고, 일부만 되돌린 결과도 다시 열린다', () => {
  const before = file({ rootNodes: [{ id: 'a', text: '하나', children: [] }, { id: 'b', text: '둘', children: [] }] });
  const model = createOutlineModel(read(before));
  const store = createOutlineEditorStore(model);
  store.getState().updateText('a', '하나 고침');
  store.getState().toggleCompleted('b');
  const review = createVersionControl().review([{ path: '계획.outline', content: before }], [{ path: '계획.outline', content: serializeOutline(model.getDocument()) }]);
  const [diff] = review.getState().files;
  expect(diff!.body.type).toBe('outline');
  expect(diff!.changes.map(({ id }) => id)).toEqual(['node:a', 'node:b']);
  const kept = read(diff!.compose(new Set(['node:a'])) as string);
  expect(kept.rootNodes.map(({ text, isCompleted }) => [text, isCompleted ?? false])).toEqual([['하나', false], ['둘', true]]);
});

it('글자 모양을 나누고, 원래 글자의 자리를 기억한다', () => {
  const kinds = (text: string) => parseInline(text).map(({ kind, text: shown, styles }) => [kind, shown, ...styles].join(':'));
  expect(kinds('**굵은 [[문서|이름]]** 끝')).toEqual(['text:굵은 :bold', 'wikilink:이름:bold', 'text: 끝']);
  expect(kinds('a*b*c 2 * 3 * 4')).toEqual(['text:a', 'text:b:italic', 'text:c 2 * 3 * 4']);
  expect(kinds('`**그대로**` file_name_x')).toEqual(['code:**그대로**', 'text: file_name_x']);
  expect(kinds('#태그 a#b #123 https://a.com/x(1).')).toEqual(['tag:#태그', 'text: a#b #123 ', 'link:https://a.com/x(1', 'text:).']);
  for (const token of parseInline('가 **나 `다`** [[라|마]] [바](https://a.com) #사')) {
    expect('가 **나 `다`** [[라|마]] [바](https://a.com) #사'.slice(token.start, token.start + token.text.length)).toBe(token.text);
  }
});

it('쓰고 있는 [[ 만 찾는다', () => {
  expect(wikilinkQueryAt('앞 [[회의', 6)).toEqual({ start: 2, query: '회의' });
  expect(wikilinkQueryAt('[[회의]] 뒤', 8)).toBeNull();
  expect(wikilinkQueryAt('[[회의|이름', 7)).toBeNull();
});
