import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { EditorView, type EditorViewProps } from '../../src/react';
import { testHighlight } from './testHighlight';

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
});

const render = (props: EditorViewProps) => root.render(<EditorView {...props} />);
const heading = (name: string) => page.getByRole('heading', { name, exact: true });
const editable = () => container.querySelector('.tiptap')?.getAttribute('contenteditable');

describe('EditorView', () => {
  test('markdown: 화면에 띄운다', async () => {
    render({ markdown: '# 제목\n' });
    await expect.element(heading('제목')).toBeVisible();
  });

  test('markdown: 처음 한 번만 읽는다. 나중에 바뀌어도 편집 중인 내용을 덮지 않는다', async () => {
    const onChange = vi.fn();
    render({ markdown: '# 제목\n', onChange });
    await userEvent.click(heading('제목'));
    await userEvent.keyboard('{End}!');
    await expect.element(heading('제목!')).toBeVisible();

    // onChange를 바꿔 끼워서, 새 props가 실제로 반영된 뒤에 확인한다
    const nextOnChange = vi.fn();
    render({ markdown: '# 다른 제목\n', onChange: nextOnChange });
    await userEvent.keyboard('?');
    await expect.poll(() => nextOnChange.mock.lastCall).toEqual(['# 제목!?\n']);
  });

  test('onChange: 입력할 때마다 Markdown으로 알려 준다. 띄우기만 해서는 부르지 않는다', async () => {
    const onChange = vi.fn();
    render({ markdown: '# 제목\n', onChange });
    await userEvent.click(heading('제목'));
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.keyboard('{End}!');
    await expect.poll(() => onChange.mock.lastCall).toEqual(['# 제목!\n']);
  });

  test('measure: 여는 일과 고친 뒤의 일을 이름과 함께, 안에서 일어난 것은 안에 놓아 감싼다', async () => {
    const order: string[] = [];
    const measure: EditorViewProps['measure'] = (name, work) => {
      order.push(name);
      const result = work();
      order.push(`/${name}`);
      return result;
    };
    render({ markdown: '# 제목\n', measure });
    await userEvent.click(heading('제목'));
    const pair = (name: string) => [name, `/${name}`];
    // 견줄 바탕은 연 뒤 한가할 때 미리 바꿔 둔다
    await expect.poll(() => order).toEqual(['editor.create', ...pair('markdown.prepare'), ...pair('editor.schema'), ...pair('markdown.parse'), '/editor.create', ...pair('editor.mount'), ...pair('markdown.serialize')]);

    order.length = 0;
    await userEvent.keyboard('{End}!');
    await expect.element(heading('제목!')).toBeVisible();
    expect(order).toEqual(pair('markdown.serialize'));
  });

  test('extensions: 꽂은 확장이 화면에 그려지고 그 표기로 저장된다', async () => {
    const onChange = vi.fn();
    render({ markdown: '==강조==\n', extensions: [testHighlight], onChange });
    await expect.poll(() => container.querySelector('mark')?.textContent).toBe('강조');

    await userEvent.click(page.getByText('강조'));
    await userEvent.keyboard('{End}!');
    await expect.poll(() => onChange.mock.lastCall).toEqual(['==강조!==\n']);
  });

  test('onReady: 준비된 편집기를 넘겨준다', async () => {
    const onReady = vi.fn();
    render({ markdown: '# 제목\n', onReady });
    await expect.poll(() => onReady.mock.lastCall?.[0].getMarkdown()).toBe('# 제목\n');
    expect(onReady).toHaveBeenCalledOnce();
  });

  test('바깥에서 바뀐 내용을 받으면 화면만 바뀌고 onChange는 부르지 않는다. 이어서 고치면 부른다', async () => {
    const onChange = vi.fn();
    const onReady = vi.fn<NonNullable<EditorViewProps['onReady']>>();
    render({ markdown: '# 제목\n', onChange, onReady });
    await expect.poll(() => onReady.mock.calls.length).toBe(1);
    onReady.mock.calls[0][0].commands.updateMarkdown('# 바깥 제목\n');
    await expect.element(heading('바깥 제목')).toBeVisible();
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.click(heading('바깥 제목'));
    await userEvent.keyboard('{End}!');
    await expect.poll(() => onChange.mock.lastCall).toEqual(['# 바깥 제목!\n']);
  });

  test('editable: 기본은 편집할 수 있고, false면 읽기 전용이다', async () => {
    render({ markdown: '# 제목\n' });
    await expect.poll(editable).toBe('true');

    root.unmount();
    root = createRoot(container);
    render({ markdown: '# 제목\n', editable: false });
    await expect.poll(editable).toBe('false');
  });

  test('editable: 띄운 뒤에 바꿔도 적용된다', async () => {
    render({ markdown: '# 제목\n', editable: true });
    await expect.poll(editable).toBe('true');
    render({ markdown: '# 제목\n', editable: false });
    await expect.poll(editable).toBe('false');
    render({ markdown: '# 제목\n', editable: true });
    await expect.poll(editable).toBe('true');
  });
});
