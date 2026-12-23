import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
afterEach(() => close());
const pageLabel = page.getByTestId('page');

/** 화면에 그려진 캔버스·그림에서 표시 자리 한가운데의 색을 읽는다 */
async function colorUnder(marker: Element): Promise<number[]> {
  const box = marker.getBoundingClientRect();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  for (const layer of document.querySelectorAll<HTMLCanvasElement | HTMLImageElement>('.renderer-stage canvas, .renderer-stage img')) {
    const area = layer.getBoundingClientRect();
    if (x < area.left || x > area.right || y < area.top || y > area.bottom) continue;
    const width = layer instanceof HTMLCanvasElement ? layer.width : layer.naturalWidth;
    const height = layer instanceof HTMLCanvasElement ? layer.height : layer.naturalHeight;
    if (!width || !height) continue;
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('2d')!;
    context.drawImage(layer, ((x - area.left) / area.width) * width, ((y - area.top) / area.height) * height, 1, 1, 0, 0, 1, 1);
    const color = [...context.getImageData(0, 0, 1, 1).data];
    if (color[3]) return color;
  }
  return [];
}
const RED = [255, 0, 0, 255];

it('실제 PDF를 그리고, 확대하거나 먼 쪽으로 옮겨도 표시가 빨간 네모 위에 있다', async () => {
  close = openBook(App, 'pdf-viewer');
  await expect.element(pageLabel).toMatchTextContent('1쪽 / 120쪽');
  const first = page.getByRole('button', { name: '근거 1' });
  await expect.poll(() => colorUnder(first.element())).toEqual(RED);

  const before = first.element().getBoundingClientRect().width;
  await page.getByRole('button', { name: '확대' }).click();
  await expect.poll(() => first.element().getBoundingClientRect().width).toBeGreaterThan(before);
  await expect.poll(() => colorUnder(first.element())).toEqual(RED);

  await page.getByRole('button', { name: '90쪽 위험으로' }).click();
  await expect.element(pageLabel).toMatchTextContent('90쪽 / 120쪽');
  const far = page.getByRole('button', { name: '위험 90' });
  await expect.poll(() => colorUnder(far.element())).toEqual(RED);
  await page.getByRole('button', { name: '다음 쪽' }).click();
  await expect.element(pageLabel).toMatchTextContent('91쪽 / 120쪽');
  // 보이는 쪽만 그린다
  expect(document.querySelectorAll('.renderer-stage canvas, .renderer-stage img').length).toBeLessThan(40);
});

it('글을 고르면 쪽과 글을 알려 준다', async () => {
  close = openBook(App, 'pdf-viewer');
  const marker = page.getByRole('button', { name: '근거 1' });
  await expect.poll(() => colorUnder(marker.element())).toEqual(RED);
  // 제목은 네모보다 위에 있다. 네모의 크기로 쪽 배율을 구해 제목 위를 두 번 누른다
  const stage = document.querySelector('.renderer-stage')!.getBoundingClientRect();
  const box = marker.element().getBoundingClientRect();
  const scale = box.width / 200;
  const position = { x: box.x - 100 * scale + 80 * scale - stage.x, y: box.y - 200 * scale + 52 * scale - stage.y };
  await userEvent.dblClick(document.querySelector('.renderer-stage')!, { position });
  await expect.element(page.getByText(/고른 글: 1쪽 "Sample/)).toBeVisible();
});

const button = (name: string) => page.getByRole('button', { name, exact: true });

it('고른 글에 형광펜을 긋고, 되돌리고, 저장한 파일에도 남는다', async () => {
  close = openBook(App, 'pdf-viewer');
  await button('보고서').click();
  await expect.element(pageLabel).toMatchTextContent('1쪽 / 4쪽');
  await button('옆 패널').click();
  await page.getByRole('tab', { name: '찾기' }).click();
  await page.getByLabelText('찾을 글').fill('해지');
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByText('1 / 9')).toBeVisible();
  await expect.poll(() => document.querySelectorAll('.renderer-marker[data-kind="search"]').length).toBeGreaterThan(1);

  await button('모두 형광펜').click();
  await page.getByRole('tab', { name: '표시', exact: true }).click();
  const marks = () => document.querySelectorAll('.renderer-mark').length;
  await expect.poll(marks).toBe(9);
  await button('실행 취소').click();
  await expect.poll(marks).toBe(0);
  await button('다시 실행').click();
  await expect.poll(marks).toBe(9);

  await button('저장').click();
  await expect.element(page.getByText(/저장한 파일을 다시 열었습니다/)).toBeVisible();
  await button('옆 패널').click();
  await page.getByRole('tab', { name: '표시', exact: true }).click();
  await expect.poll(marks).toBe(9);
});

it('쪽을 옮기고 지우고 되돌린다', async () => {
  close = openBook(App, 'pdf-viewer');
  await button('보고서').click();
  await expect.element(pageLabel).toMatchTextContent('1쪽 / 4쪽');
  await button('옆 패널').click();
  await page.getByRole('tab', { name: '쪽', exact: true }).click();
  await page.getByRole('checkbox', { name: '3쪽 고르기' }).click();
  await button('앞으로 옮기기').click();
  await expect.element(page.getByText('대상 쪽: 2')).toBeVisible();
  await button('쪽 지우기').click();
  await expect.element(pageLabel).toMatchTextContent('/ 3쪽');
  await button('실행 취소').click();
  await expect.element(pageLabel).toMatchTextContent('/ 4쪽');
});

it('비밀번호가 걸린 파일을 연다', async () => {
  close = openBook(App, 'pdf-viewer');
  await button('비밀번호(1234)').click();
  await page.getByLabelText('비밀번호', { exact: true }).fill('0000');
  await button('열기').click();
  await expect.element(page.getByText('비밀번호가 다릅니다')).toBeVisible();
  await page.getByLabelText('비밀번호', { exact: true }).fill('1234');
  await button('열기').click();
  await expect.element(page.getByLabelText('쪽 번호')).toBeVisible();
});

it('이미지를 보여 주고, 깨진 파일과 모르는 형식을 알린다', async () => {
  close = openBook(App, 'other-files');
  await expect.element(page.getByRole('img', { name: '도표.svg' })).toBeVisible();
  const circle = page.getByRole('button', { name: '원', exact: true }).element().getBoundingClientRect();
  expect(circle.width).toBeCloseTo(80, 0);
  // 확대하면 그림과 표시가 함께 커지고, 가운데가 그대로 있다
  await page.getByRole('region', { name: '이미지', exact: true }).getByRole('button', { name: '확대' }).click();
  const bigger = page.getByRole('button', { name: '원', exact: true }).element().getBoundingClientRect();
  expect(bigger.width).toBeCloseTo(100, 0);
  expect(bigger.x + bigger.width / 2).toBeCloseTo(circle.x + circle.width / 2, 0);
  for (const label of ['깨진 PDF', '깨진 이미지']) {
    await expect.element(page.getByRole('region', { name: label, exact: true }).getByRole('alert')).toMatchTextContent(/파일을 열지 못했습니다/);
  }
  await expect.element(page.getByRole('region', { name: '모르는 형식' }).getByRole('alert')).toMatchTextContent(/아직 볼 수 없습니다/);
});
