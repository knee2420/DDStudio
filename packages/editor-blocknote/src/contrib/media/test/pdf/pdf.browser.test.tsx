import { createElement } from 'react';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
import { NodeSelection } from '@tiptap/pm/state';
import { addUrl, chooseBlock, openEditor } from '../../../../../test/openEditor';

/** 블록은 PDF 둘레의 여백을 눌러 고른다 */
const clickMargin = (container: HTMLElement) => userEvent.click(container.querySelector('.dd-pdf-frame')!, { position: { x: 60, y: 3 } });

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
  await clickMargin(opened.container);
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

const READER = '글 앞\n\n:::pdf {src="보고서.pdf" height="300"} :::\n\n글 뒤\n';
const openReader = async () => {
  const opened = await openEditor(READER, {
    services: {
      ...sampleServices(),
      renderPdf: () => createElement('div', { className: 'app-embed-pdf', style: { height: '200px' } }, createElement('p', { 'data-testid': 'line' }, '매출은 백억이다'), createElement('input', { 'aria-label': '찾을 말' }), createElement('canvas', { width: 80, height: 60 })),
    },
  });
  const line = opened.container.querySelector<HTMLElement>('[data-testid="line"]')!;
  const dragText = async () => {
    const { height } = line.getBoundingClientRect();
    await userEvent.dragAndDrop(line, line, { sourcePosition: { x: 1, y: height / 2 }, targetPosition: { x: 200, y: height / 2 } });
  };
  /** 지금 자리에서 Ctrl+C를 눌렀을 때 편집기가 끼어들어 담는 것. 끼어들지 않으면 브라우저가 고른 글을 담는다 */
  const copied = () => {
    const event = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
    (window.getSelection()!.anchorNode?.parentElement ?? document.activeElement!).dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { ...opened, line, dragText, copied, isPicked: () => opened.editor.state.selection instanceof NodeSelection };
};

test('PDF 안의 글자를 끌어도 블록이 골라지지 않고, 복사하면 고른 글이 담긴다', async () => {
  const { dragText, copied, isPicked, container } = await openReader();
  await dragText();
  expect(window.getSelection()!.toString()).toBe('매출은 백억이다');
  expect(isPicked()).toBe(false);
  expect(copied()).toBe(false);
  await userEvent.click(container.querySelector('canvas')!);
  expect(isPicked()).toBe(false);
});

test('PDF 안에서 누른 Delete와 글자는 문서를 고치지 않는다. 글에 커서가 있었어도 그렇다', async () => {
  const { cursorAfter, line, container, markdown } = await openReader();
  cursorAfter('글 앞');
  await userEvent.click(line);
  await userEvent.keyboard('{Backspace}{Delete}{Enter}가x');
  expect(markdown()).toBe(READER);
  // 글자가 없는 곳을 누르거나, 안의 화면이 누르기를 막아도 같다
  const canvas = container.querySelector('canvas')!;
  for (const block of [false, true]) {
    if (block) canvas.addEventListener('mousedown', (event) => event.preventDefault());
    cursorAfter('글 앞');
    await userEvent.click(canvas);
    await userEvent.keyboard('{Backspace}나y');
    expect(markdown()).toBe(READER);
  }
  await userEvent.click(container.querySelector('input')!);
  await userEvent.keyboard('ab{Backspace}');
  expect(container.querySelector('input')!.value).toBe('a');
  expect(markdown()).toBe(READER);
});

test('여백으로 고른 블록은 테두리만 두르고, 안을 누르면 풀린다. 고른 채로 Delete를 누르면 지워진다', async () => {
  const { container, line, isPicked, markdown } = await openReader();
  await clickMargin(container);
  expect(isPicked()).toBe(true);
  const cover = getComputedStyle(container.querySelector('.bn-block-content[data-content-type="pdf"] > *')!, '::after');
  expect(cover.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(cover.boxShadow).toContain('inset');
  for (const inside of [line, container.querySelector('input')!, container.querySelector('canvas')!]) {
    await clickMargin(container);
    expect(isPicked()).toBe(true);
    await userEvent.click(inside);
    expect(isPicked()).toBe(false);
    await userEvent.keyboard('{Delete}');
    expect(markdown()).toBe(READER);
  }
  await clickMargin(container);
  await userEvent.keyboard('{Delete}');
  await expect.poll(markdown).not.toContain(':::pdf');
  expect(markdown()).toContain('글 앞');
});
