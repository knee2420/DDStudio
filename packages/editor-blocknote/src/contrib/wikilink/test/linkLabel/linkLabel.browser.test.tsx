import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('| 뒤의 글자를 보여 준다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('[[[[여행 계획|지난 여행]]');
  await expect.poll(() => opened.container.querySelector('.dd-wikilink')?.textContent).toBe('지난 여행');
  expect(opened.markdown()).toBe('[wikilink target="여행 계획" label="지난 여행"]\n');
});
