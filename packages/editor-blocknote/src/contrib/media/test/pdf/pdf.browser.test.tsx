import { createElement } from 'react';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
import { addUrl, chooseBlock, openEditor } from '../../../../../test/openEditor';

test('화면에 띄운다', async () => {
  const opened = await openEditor(':::pdf {src="보고서.pdf"} :::\n');
  await expect.poll(() => opened.container.querySelectorAll('iframe').length).toBe(1);
  expect(opened.markdown()).toBe(':::pdf {src="보고서.pdf"} :::\n');
});

test('/PDF: 주소로 넣는다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, 'PDF');
  await addUrl('PDF 삽입', 'files/a.pdf');
  await expect.poll(opened.markdown).toBe(':::pdf {src="files/a.pdf"} :::\n');
});

test('width·height·page 속성을 마크다운과 왕복 저장하고 renderPdf가 있으면 커스텀 뷰어를 그린다', async () => {
  const opened = await openEditor(':::pdf {src="보고서.pdf" width="520" height="360" page="3"} :::\n', {
    services: {
      ...sampleServices(),
      renderPdf: ({ url, page, height }) =>
        createElement('div', { 'data-testid': 'custom-pdf', 'data-url': url, 'data-page': String(page), 'data-height': String(height) }, `PDF:${url}`),
    },
  });
  await expect.poll(() => opened.container.querySelector('[data-testid="custom-pdf"]')?.getAttribute('data-page')).toBe('3');
  expect(opened.container.querySelectorAll('iframe').length).toBe(0);
  expect(opened.markdown()).toBe(':::pdf {src="보고서.pdf" width="520" height="360" page="3"} :::\n');
});

test('적어 둔 1쪽도 지우지 않는다', async () => {
  expect((await openEditor(':::pdf {src="보고서.pdf" page="1"} :::\n')).markdown()).toBe(':::pdf {src="보고서.pdf" page="1"} :::\n');
});

test('PDF 블록 툴바에는 PDF 도구만 남고 이미지 캡션이나 형광펜은 뜨지 않는다', async () => {
  const opened = await openEditor(':::pdf {src="보고서.pdf"} :::\n', {
    services: {
      ...sampleServices(),
      renderPdf: ({ url, height }) =>
        createElement('div', { className: 'app-embed-pdf', style: { height: `${height ?? 240}px` } }, url),
    },
  });
  await userEvent.click(opened.container.querySelector('.dd-pdf-host')!);
  await expect.poll(() => page.getByRole('button', { name: 'PDF 교체' }).elements().length).toBe(1);
  expect(page.getByRole('button', { name: 'PDF 다운로드' }).elements()).toHaveLength(1);
  expect(page.getByRole('button', { name: 'PDF 삭제' }).elements()).toHaveLength(1);
  expect(page.getByRole('button', { name: /캡션/ }).elements()).toHaveLength(0);
  expect(page.getByRole('button', { name: /이름/ }).elements()).toHaveLength(0);
  expect(page.getByRole('button', { name: '형광펜' }).elements()).toHaveLength(0);
  expect(page.getByRole('button', { name: 'Marker 달기' }).elements()).toHaveLength(0);
});

test('상·하 핸들을 끌면 높이가 바뀌고 마크다운에 남는다', async () => {
  const opened = await openEditor(':::pdf {src="보고서.pdf" height="300"} :::\n', {
    services: {
      ...sampleServices(),
      renderPdf: ({ url, height }) =>
        createElement('div', { className: 'app-embed-pdf', 'data-testid': 'custom-pdf', style: { height: `${height ?? 480}px` } }, url),
    },
  });
  const bottom = opened.container.querySelector('.dd-pdf-resize-handle[data-edge="bottom"]') as HTMLElement;
  bottom.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientY: 300 }));
  window.dispatchEvent(new MouseEvent('mousemove', { clientY: 420 }));
  window.dispatchEvent(new MouseEvent('mouseup', { clientY: 420 }));
  await expect.poll(opened.markdown).toBe(':::pdf {src="보고서.pdf" height="420"} :::\n');

  const top = opened.container.querySelector('.dd-pdf-resize-handle[data-edge="top"]') as HTMLElement;
  top.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientY: 200 }));
  window.dispatchEvent(new MouseEvent('mousemove', { clientY: 140 }));
  window.dispatchEvent(new MouseEvent('mouseup', { clientY: 140 }));
  await expect.poll(opened.markdown).toBe(':::pdf {src="보고서.pdf" height="480"} :::\n');
});
