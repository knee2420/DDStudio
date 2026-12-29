import { expect, onTestFinished, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { sampleServices } from '../../../dev/sampleServices';
import { openEditor } from '../../openEditor';

test('글자를 고르고 주소를 붙여 넣으면 그 글자에 링크가 걸린다', async () => {
  const opened = await openEditor('앞 글자 뒤\n');
  opened.select('글자');
  opened.paste({ 'text/plain': 'https://example.com' });
  await expect.poll(opened.markdown).toBe('앞 [글자](https://example.com) 뒤\n');
});

test('주소만 붙여 넣으면 링크가 된다', async () => {
  const opened = await openEditor('앞\n');
  opened.cursorAfter('앞');
  opened.paste({ 'text/plain': 'https://example.com' });
  await expect.poll(opened.markdown).toBe('앞<https://example.com>\n');
});

test('주소를 치고 띄어 쓰면 링크가 된다', async () => {
  const opened = await openEditor('앞\n');
  opened.cursorAfter('앞');
  await userEvent.keyboard(' https://example.com 뒤');
  await expect.poll(opened.markdown).toBe('앞 <https://example.com> 뒤\n');
});

test('링크를 누르면 앱이 연다. 새 창은 뜨지 않는다', async () => {
  const services = sampleServices();
  const opened = window.open;
  const windows: unknown[] = [];
  window.open = (url) => (windows.push(url), null);
  onTestFinished(() => void (window.open = opened));
  await openEditor('[안내](https://example.com/a)\n', { services });
  await userEvent.click(document.querySelector('a[href="https://example.com/a"]')!);
  await expect.poll(() => services.calls).toEqual(['링크 열기: https://example.com/a']);
  expect(windows).toEqual([]);
});
