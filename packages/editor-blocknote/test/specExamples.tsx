import { TextSelection } from '@tiptap/pm/state';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Spec } from '../dev/spec';
import type { DocumentEditor } from '../src/index';
import { openEditor } from './openEditor';

/** 명세의 예시를 하나씩 실제로 눌러 본다. 페이지에 적힌 것과 동작이 다르면 실패한다 */
export function testExamples({ slots }: Spec): void {
  const rows = Object.values(slots).flatMap((rows) => rows.filter((row) => row.example));
  test.each(rows.map((row) => [`${row.name} · ${row.when ?? row.result}`, row.example!] as const))('%s', async (_name, [before, keys, after]) => {
    const { editor } = await openEditor(before);
    takeCursor(editor);
    await userEvent.keyboard(keys);
    await expect.poll(() => withCursor(editor)).toBe(after);
  });
}

/** 글에 적힌 |를 지우고 그 자리에 커서를 둔다. 둘이면 그 사이를 고른다 */
function takeCursor(editor: DocumentEditor): void {
  const { tr, doc } = editor.state;
  const found: number[] = [];
  doc.descendants((node, pos) => {
    if (node.isText) for (const { index } of node.text!.matchAll(/\|/g)) found.push(pos + index);
  });
  found.toReversed().forEach((at) => tr.delete(at, at + 1));
  const [anchor, head = anchor] = found.map((at, index) => at - index);
  editor.view.focus();
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, anchor, head)).setMeta('addToHistory', false));
}

/** 커서 자리에 |를 적은 Markdown */
function withCursor({ state, markdown }: DocumentEditor): string {
  const { tr, selection } = state;
  if (!selection.empty) tr.insertText('|', selection.to);
  tr.insertText('|', selection.from);
  return markdown.serialize(tr.doc.toJSON()).trimEnd();
}
