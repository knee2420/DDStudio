import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());
const frame = () => document.querySelector<HTMLIFrameElement>('.renderer-web iframe')!;
const marks = (name: string) => [...document.querySelectorAll<HTMLElement>('.renderer-web .renderer-marker')].filter((el) => el.querySelector(`[aria-label="${name}"]`));

/** 표시 아래에 실제로 있는 글 */
function textUnder(mark: HTMLElement) {
  const box = mark.getBoundingClientRect();
  const from = frame().getBoundingClientRect();
  const y = box.top + box.height / 2 - from.top;
  const at = (x: number) => frame().contentDocument!.caretPositionFromPoint(x, y)!;
  const range = frame().contentDocument!.createRange();
  const [start, end] = [at(box.left - from.left + 1), at(box.right - from.left - 1)];
  range.setStart(start.offsetNode, start.offset);
  range.setEnd(end.offsetNode, end.offset);
  return range.toString();
}
async function open() {
  close = openBook(App, 'web-page');
  await expect.poll(() => marks('근거 1').length).toBeGreaterThan(0);
}

it('근거로 든 문장만 짚고, 원문에 없는 인용은 없다고 알린다', async () => {
  await open();
  expect(marks('근거 1').map(textUnder).join('')).toContain('버스 요금');
  expect(marks('근거 3')).toHaveLength(0);
  await expect.element(page.getByTestId('fare')).toMatchTextContent(/원문에 그대로 있음/);
  await expect.element(page.getByTestId('wrong')).toMatchTextContent(/비슷한 문장만 있음/);
});

it('글자를 키워 줄이 바뀌어도 같은 문장을 짚는다', async () => {
  await open();
  const before = marks('근거 2')[0]!.offsetTop;
  await page.getByRole('button', { name: '글자 크게' }).click();
  await page.getByRole('button', { name: '글자 크게' }).click();
  await expect.poll(() => marks('근거 2')[0]!.offsetTop).toBeGreaterThan(before + 20);
  expect(marks('근거 2').map(textUnder).join('')).toContain('청소년 요금은 그대로');
});

it('원문에서 보기를 누르면 그 문장이 화면 안으로 온다', async () => {
  await open();
  await page.getByTestId('youth').getByRole('button', { name: '원문에서 보기' }).click();
  await expect.poll(() => {
    const [box, view] = [marks('근거 2')[0]!.getBoundingClientRect(), document.querySelector('.renderer-web')!.getBoundingClientRect()];
    return box.top > view.top && box.bottom < view.bottom;
  }).toBe(true);
});

it('페이지의 스크립트와 옮겨 가기, 그림 요청을 막는다', async () => {
  await open();
  const inner = frame().contentDocument!;
  expect(document.title).not.toContain('뚫림');
  expect(inner.title).toBe('버스 요금');
  expect(inner.querySelector('script, meta[http-equiv=refresh], [onload], [onerror]')).toBeNull();
  expect(frame().sandbox.contains('allow-scripts')).toBe(false);
  expect(inner.querySelector<HTMLMetaElement>('meta')!.content).toContain('img-src data:');
  expect(inner.querySelector('img')!.naturalWidth).toBe(0);
});

it('고른 글을 인용하고, 링크는 앱에 넘긴다', async () => {
  await open();
  const inner = frame().contentDocument!;
  const range = inner.createRange();
  range.selectNodeContents(inner.querySelector('h1')!);
  inner.getSelection()!.addRange(range);
  inner.dispatchEvent(new PointerEvent('pointerup'));
  await page.getByRole('button', { name: '인용' }).click();
  await expect.element(page.getByText(/인용: 버스 요금, 이렇게 바뀐다/)).toBeVisible();
  inner.querySelector('a')!.click();
  await expect.element(page.getByText(/링크: https:\/\/news\.example\/articles\/2/)).toBeVisible();
});
