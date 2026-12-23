/** "선택" 불릿: 고른 상태는 완료가 아니므로 숨기거나 흐리지 않고, 텍스트로는 `( )` / `(v)` 로 오간다. */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { OutlineNode } from '../src/index';
import { parseOutlineToNodes } from '../src/core/parseOutlineToNodes';
import { toOutlineText } from '../src/core/toOutlineText';
import { flattenTree } from '../src/core/flatten';
import { toBoardViewModel } from '../src/core/toBoardViewModel';
import { outlineNodeSchema } from '../src/file/outlineSchema';

const node = (id: string, extra: Partial<OutlineNode> = {}, children: OutlineNode[] = []): OutlineNode => ({
  id,
  text: id,
  children,
  ...extra,
});

test('선택 불릿은 텍스트로 ( ) / (v) 가 되고 다시 선택 불릿으로 읽힌다', () => {
  const nodes = [
    node('후보', {}, [
      node('ProseMirror', { nodeType: 'choice', isCompleted: true }),
      node('BlockNote', { nodeType: 'choice' }),
      node('할 일', { nodeType: 'todo' }),
    ]),
  ];
  const text = toOutlineText(nodes);
  assert.equal(text, '- 후보\n  - (v) ProseMirror\n  - ( ) BlockNote\n  - [ ] 할 일');

  const parsed = parseOutlineToNodes(text)[0].children;
  assert.deepEqual(
    parsed.map((n) => [n.text, n.nodeType, n.isCompleted]),
    [
      ['ProseMirror', 'choice', true],
      ['BlockNote', 'choice', false],
      ['할 일', 'todo', false],
    ]
  );
});

test('불릿 기호 없는 괄호 글은 선택으로 읽지 않는다', () => {
  const [n] = parseOutlineToNodes('(v) 그냥 글');
  assert.equal(n.nodeType, 'bullet');
  assert.equal(n.text, '(v) 그냥 글');
});

test('고른 선택 불릿은 완료 숨기기에 걸리지 않고 하위를 흐리지 않는다', () => {
  const tree = [node('dockview', { nodeType: 'choice', isCompleted: true }, [node('메모')])];
  const rows = flattenTree(tree, null, { hideCompleted: true });
  assert.deepEqual(rows.map((r) => [r.id, r.isAncestorCompleted]), [
    ['dockview', false],
    ['메모', false],
  ]);
});

test('완료 처리된 할 일은 지금처럼 숨겨진다', () => {
  const tree = [node('끝난 일', { nodeType: 'todo', isCompleted: true }, [node('하위')])];
  assert.equal(flattenTree(tree, null, { hideCompleted: true }).length, 0);
});

test('보드에서 완료 카드 숨기기를 켜도 고른 선택 카드는 남는다', () => {
  const board = toBoardViewModel(
    [node('열', {}, [node('고름', { nodeType: 'choice', isCompleted: true }), node('끝남', { isCompleted: true })])],
    null,
    { hideCompletedCards: true }
  );
  assert.deepEqual(board.columns[0].cards.map((c) => c.id), ['고름']);
});

test('파일 스키마가 choice 종류를 받아들인다', () => {
  assert.equal(outlineNodeSchema.safeParse(node('a', { nodeType: 'choice', isCompleted: true })).success, true);
});
