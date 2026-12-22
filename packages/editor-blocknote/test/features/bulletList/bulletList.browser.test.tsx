import { describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';
import { testExamples } from '../../specExamples';
import { spec } from './spec';

describe('명세의 예시', () => testExamples(spec));

test('되돌리기 한 번이면 Backspace 전으로 돌아간다', async () => {
  const opened = await openEditor('- 하나\n  - 가\n  - 끝\n');
  opened.select('끝');
  await userEvent.keyboard('{ArrowLeft}{Backspace}');
  await expect.poll(opened.markdown).toBe('- 하나\n  - 가\n\n  끝\n');
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(opened.markdown).toBe('- 하나\n  - 가\n  - 끝\n');
});
