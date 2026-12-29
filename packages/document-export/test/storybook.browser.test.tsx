import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('글을 고치면 미리보기가 바뀐다', async () => {
  close = openBook(App, 'playground');
  await page.getByLabelText('문서').fill('# 새 제목\n\n==칠한 글==\n');
  await expect.poll(() => (document.querySelector('iframe') as HTMLIFrameElement).contentDocument?.querySelector('mark')?.textContent).toBe('칠한 글');
});
