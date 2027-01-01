import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { linkDocuments, participant } from '../../../../../dev/linkDocuments';
import { contribExtensions, createEditor, getMarkers, MARKER_KINDS, type DocumentEditor } from '../../../../../src/index';
import { DocumentOutline, MarkerNotes, PropertiesView } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

const MARKDOWN = '> 인용\n\n둘째 문단\n\n![그림](a.png)\n';
const rectOf = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
const titleInput = () => page.getByRole('textbox', { name: '제목' });
const number = (value: string) => page.getByRole('button', { name: value, exact: true });
const summary = (editor: DocumentEditor) => getMarkers(editor).map(({ kind, title, text }) => [kind, title, text]);

describe('화면에서 달고, 고치고, 뗀다', () => {
  test('글자를 골라 달고, 번호를 눌러 고치고 뗀다', async () => {
    const opened = await openEditor(MARKDOWN);
    opened.select('둘째');
    await page.getByRole('button', { name: 'Marker 달기' }).click();
    await expect.element(titleInput()).toHaveFocus();
    await userEvent.keyboard('확인{Enter}');
    expect(summary(opened.editor)).toEqual([['note', '확인', '']]);
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    await expect.element(page.getByText('둘째', { exact: true })).toHaveAttribute('data-marker', 'note');

    await number('1').click();
    await page.getByRole('combobox', { name: '종류' }).click();
    await page.getByRole('option', { name: '경고' }).click();
    await page.getByRole('textbox', { name: '설명' }).fill('다시 볼 것');
    expect(summary(opened.editor)).toEqual([['warning', '확인', '다시 볼 것']]);
    await page.getByRole('button', { name: 'Marker 떼기' }).click();
    expect(getMarkers(opened.editor)).toEqual([]);
    expect(opened.container.querySelector('[data-marker]')).toBeNull();
    expect(opened.markdown()).toBe(MARKDOWN);
  });

  test('/ 메뉴로 달면 지금 블록에 붙는다', async () => {
    const opened = await openEditor(MARKDOWN);
    opened.cursorAfter('둘째 문단');
    await userEvent.keyboard(' /marker');
    await expect.element(page.getByRole('option', { name: /Marker/ })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect.element(titleInput()).toHaveFocus();
    await userEvent.keyboard('문단{Escape}');
    expect(summary(opened.editor)).toEqual([['note', '문단', '']]);
    expect(page.getByText('둘째 문단').element().closest('.dd-marker-box')).not.toBeNull();
  });

  test('⋮⋮ 메뉴로 블록에 단다', async () => {
    const opened = await openEditor(MARKDOWN);
    await userEvent.hover(page.getByText('둘째 문단'));
    await page.getByRole('button', { name: '블록 메뉴 열기' }).click();
    await page.getByRole('menuitem', { name: 'Marker 달기' }).click();
    await expect.element(titleInput()).toHaveFocus();
    expect(page.getByText('둘째 문단').element().closest('.dd-marker-box')).not.toBeNull();
    expect(getMarkers(opened.editor)).toHaveLength(1);
  });

  test('에이전트가 단 것도 사람이 보고, 고치고, 뗀다. 누가 달았는지 보인다', async () => {
    const [person, agent] = [participant('사람', '#1a7f3c'), participant('에이전트', '#6a00f5')];
    const opened = await openEditor(MARKDOWN, { collaboration: person });
    const stop = linkDocuments(person, agent);
    const other = createEditor({ markdown: '', extensions: contribExtensions(), collaboration: agent });
    other.commands.addMarker({ at: { quote: '둘째' }, kind: 'evidence', title: '근거' });
    await number('1').click();
    await expect.element(page.getByRole('dialog').getByText('에이전트')).toBeVisible();
    await titleInput().fill('확인한 근거');
    expect(summary(other)).toEqual([['evidence', '확인한 근거', '']]);
    // 보고 있는 것을 다른 참여자가 떼면 카드도 닫힌다
    other.commands.removeMarker(getMarkers(other)[0].id);
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(getMarkers(opened.editor)).toEqual([]);
    stop();
    other.destroy();
  });

  test('읽기 전용이면 보기만 한다', async () => {
    const opened = await openEditor(MARKDOWN, { editable: false });
    opened.editor.commands.addMarker({ at: { quote: '둘째' }, title: '확인' });
    await number('1').click();
    await expect.element(titleInput()).toHaveAttribute('readonly');
    await expect.element(page.getByRole('button', { name: 'Marker 떼기' })).not.toBeInTheDocument();
  });
});

describe('대상이 자기 표시를 그린다', () => {
  /** 설명을 오른쪽에 놓는다. 편집기와 설명을 함께 감싸는 요소는 페이지다 */
  const notes = (placement?: 'side' | 'beside') => (editor: DocumentEditor) => (
    <div style={{ marginLeft: 600 }}>
      <MarkerNotes editor={editor} placement={placement} />
    </div>
  );

  test('블록과 이미지는 자기 요소에, 글자는 그 글자에 그린다. 번호는 테두리 모서리에 있다', async () => {
    const opened = await openEditor(MARKDOWN);
    opened.editor.commands.addMarker({ at: { node: 'quote' } });
    opened.editor.commands.addMarker({ at: { quote: '둘째' } });
    opened.editor.commands.addMarker({ at: { node: 'image' } });
    const boxes = [...opened.container.querySelectorAll('.dd-marker-box')];
    expect(boxes.map((box) => box.querySelector('[data-content-type]')!.getAttribute('data-content-type'))).toEqual(['quote', 'image']);
    expect(opened.container.querySelector('.dd-marker')!.textContent).toBe('둘째');
    const [box, badge] = [rectOf('.dd-marker-box'), rectOf('.dd-marker-box + .dd-marker-numbers')];
    expect(Math.abs(badge.top - box.top)).toBeLessThan(14);
    expect(Math.abs(badge.right - box.right)).toBeLessThan(14);
  });

  test('종류마다 색이 다르다', async () => {
    const opened = await openEditor(MARKDOWN);
    opened.editor.commands.addMarker({ id: 'a', at: { node: 'quote' } });
    const colors = MARKER_KINDS.map((kind) => {
      opened.editor.commands.updateMarker('a', { kind });
      return getComputedStyle(opened.container.querySelector('.dd-marker-box')!).outlineColor;
    });
    expect(new Set(colors).size).toBe(MARKER_KINDS.length);
  });

  test('설명은 대상과 높이가 같고, 겹치면 아래로 간다. 글이 늘거나 스크롤해도 어긋나지 않는다', async () => {
    const opened = await openEditor(MARKDOWN, { around: notes() });
    opened.editor.commands.addMarker({ at: { node: 'quote' }, title: '인용', text: '남의 글입니다. 길게 적어서 여러 줄이 되게 합니다. 그래도 겹치지 않습니다.' });
    opened.editor.commands.addMarker({ at: { quote: '둘째' }, title: '글자' });
    await expect.element(page.getByText(/^남의 글/)).toBeVisible();
    const [first, second] = [...document.querySelectorAll('.dd-marker-note')];
    const gap = () => Math.round(first.getBoundingClientRect().top - rectOf('.dd-marker-box').top);
    expect(gap()).toBe(0);
    expect(second.getBoundingClientRect().top).toBeGreaterThanOrEqual(first.getBoundingClientRect().bottom);

    const before = rectOf('.dd-marker-box').top;
    opened.editor.insertBlocks(Array.from({ length: 60 }, () => ({ type: 'paragraph', content: '새 문단' })), opened.editor.document[0], 'before');
    expect(rectOf('.dd-marker-box').top).toBeGreaterThan(before + 100);
    expect(gap()).toBe(0);
    window.scrollTo(0, 400);
    expect(gap()).toBe(0);
    window.scrollTo(0, 0);
  });

  test('접힌 탭 안의 설명은 숨는다', async () => {
    const opened = await openEditor(':::tabs\n\n:::tab {title="하나"}\n\n첫 탭\n\n:::\n\n:::tab {title="둘"}\n\n둘째 탭\n\n:::\n\n:::\n', { around: notes() });
    opened.editor.commands.addMarker({ at: { quote: '둘째 탭' }, title: '숨은 설명' });
    await expect.poll(() => document.querySelector('.dd-marker-note')).not.toBeNull();
    expect(rectOf('.dd-marker-note').height).toBe(0);
    await page.getByRole('tab', { name: '둘' }).click();
    await expect.poll(() => rectOf('.dd-marker-note').height).toBeGreaterThan(10);
  });

  test('이름표로 붙이면 블록에만 붙고, 올리면 설명이 나온다', async () => {
    const opened = await openEditor(MARKDOWN, { around: notes('beside') });
    opened.editor.commands.addMarker({ at: { node: 'quote' }, title: '남의 글', text: '긴 설명' });
    opened.editor.commands.addMarker({ at: { quote: '둘째' }, title: '글자' });
    await expect.element(page.getByText('남의 글')).toBeVisible();
    expect(document.querySelectorAll('.dd-marker-note')).toHaveLength(1);
    await expect.element(page.getByText('긴 설명')).not.toBeVisible();
    await userEvent.hover(page.getByText('남의 글'));
    await expect.element(page.getByText('긴 설명')).toBeVisible();
  });

  test('옆 목차와 속성은 스스로 테두리를 그리고, 번호를 누르면 고친다', async () => {
    const around = (editor: DocumentEditor) => (
      <>
        <PropertiesView editor={editor} />
        <DocumentOutline editor={editor} />
      </>
    );
    const opened = await openEditor('---\ntitle: 제목\n---\n\n# 하나\n\n# 둘\n', { around });
    opened.editor.commands.addMarker({ at: { view: 'outline' }, title: '옆 목차' });
    opened.editor.commands.addMarker({ at: { view: 'properties' }, title: '속성' });
    await expect.poll(() => [...document.querySelectorAll('[data-view][data-marker]')].map((element) => getComputedStyle(element).outlineStyle)).toEqual(['solid', 'solid']);
    await page.getByRole('button', { name: '1 옆 목차' }).click();
    await expect.element(titleInput()).toHaveValue('옆 목차');
    await page.getByRole('button', { name: 'Marker 떼기' }).click();
    await expect.poll(() => document.querySelectorAll('[data-view][data-marker]').length).toBe(1);
  });
});
