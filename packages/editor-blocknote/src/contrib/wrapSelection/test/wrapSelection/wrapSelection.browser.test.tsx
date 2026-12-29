import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('글을 고르고 괄호를 치면 감싸고, 별표를 치면 기울인다', async () => {
  const { editor, markdown: saved } = await openEditor('봄 계획\n');
  let at = 0;
  editor.state.doc.descendants((node, pos) => void (node.isText && (at = pos)));
  editor.commands.focus();
  editor.commands.setTextSelection({ from: at + 2, to: at + 4 });
  await userEvent.keyboard('(');
  await expect.poll(saved).toBe('봄 (계획)\n');
  await userEvent.keyboard('*');
  await expect.poll(saved).toBe('봄 (*계획*)\n');
});
