import { expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

test('BlockNote의 API로 복제한다. 하위 항목도 딸려 온다', () => {
  expect(
    editMarkdown('- 하나\n  - 하위\n- 둘\n', (editor) => {
      const { id: _id, ...copy } = structuredClone(editor.document[0]);
      editor.insertBlocks([{ ...copy, children: copy.children.map(({ id: _childId, ...child }: { id: string }) => child) }], editor.document[0], 'after');
    }),
  ).toBe('- 하나\n  - 하위\n- 하나\n  - 하위\n- 둘\n');
});
