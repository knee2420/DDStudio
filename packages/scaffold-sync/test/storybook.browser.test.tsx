import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('목차에서 옮기면 본문이 함께 간다', async () => {
  close = openBook(App, 'playground');
  await page.getByRole('button', { name: '결론 위로' }).click();
  await expect.element(page.getByLabelText('문서')).toHaveValue('# 결론\n\n더 넓어야 한다.\n\n# 배경\n\n관람객이 늘었다.\n\n## 자료\n\n- 조사 1\n\n');
});
