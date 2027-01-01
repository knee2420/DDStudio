import '../src/tokens/base.css';
import { useState, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Chip } from '../src/core/display/chip';
import { IconButton } from '../src/core/inputs/button';
import { Pressable } from '../src/core/inputs/pressable';
import { OptionSelect } from '../src/core/inputs/select';
import { Textarea } from '../src/core/inputs/textarea';
import { Disclosure } from '../src/core/layout/collapsible';
import { ResizeHandle } from '../src/core/layout/resize-handle';
import { Toolbar } from '../src/core/layout/toolbar';

let root: Root | null = null;

function mount(ui: ReactElement): void {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(ui);
}

afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
});

describe('짧게 쓰는 부품', () => {
  it('IconButton은 label을 이름과 말풍선으로 쓴다', async () => {
    const onClick = vi.fn();
    mount(<IconButton label="지우기" onClick={onClick}>x</IconButton>);
    const button = page.getByRole('button', { name: '지우기' });
    await button.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(button.element().getAttribute('title')).toBe('지우기');
  });

  it('Pressable은 양식을 보내지 않고, 쓰는 쪽의 클래스가 이긴다', async () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const style = document.createElement('style');
    style.textContent = '.mine { padding: 7px; }';
    document.head.prepend(style);
    mount(<form onSubmit={onSubmit}><Pressable variant="row" className="mine">줄</Pressable></form>);
    const row = page.getByRole('button', { name: '줄' });
    await row.click();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(getComputedStyle(row.element()).paddingLeft).toBe('7px');
    style.remove();
  });

  it('OptionSelect로 고르면 값이 바뀐다', async () => {
    function Demo() {
      const [value, setValue] = useState('a');
      return <OptionSelect label="종류" value={value} options={[{ value: 'a', label: '논문' }, { value: 'b', label: '책' }]} onChange={setValue} />;
    }
    mount(<Demo />);
    const select = page.getByRole('combobox', { name: '종류' });
    await expect.element(select).toHaveTextContent('논문');
    await select.click();
    await page.getByRole('option', { name: '책' }).click();
    await expect.element(select).toHaveTextContent('책');
  });

  it('Textarea는 손잡이와 속성을 그대로 넘긴다', async () => {
    const onChange = vi.fn();
    mount(<Textarea aria-label="메모" rows={4} onChange={onChange} />);
    await page.getByRole('textbox', { name: '메모' }).fill('글');
    expect(onChange).toHaveBeenCalled();
  });

  it('Disclosure는 눌러서 펼치고 접는다', async () => {
    mount(<Disclosure summary="자세히">속</Disclosure>);
    const summary = page.getByRole('button', { name: '자세히' });
    await expect.element(summary).toHaveAttribute('aria-expanded', 'false');
    await summary.click();
    await expect.element(page.getByText('속')).toBeVisible();
    await summary.click();
    await expect.poll(() => document.body.textContent?.includes('속')).toBe(false);
  });

  it('Chip은 뺄 수 있을 때만 단추를 둔다', async () => {
    const onRemove = vi.fn();
    mount(<><Chip>그대로</Chip><Chip removeLabel="가.md 빼기" onRemove={onRemove}>가.md</Chip></>);
    await page.getByRole('button', { name: '가.md 빼기' }).click();
    expect(onRemove).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('button')).toHaveLength(1);
  });

  it('Toolbar.Item은 화살표로 옮겨 다니고 모양은 넣은 것을 따른다', async () => {
    mount(<Toolbar aria-label="막대"><Toolbar.Item render={<IconButton label="하나">1</IconButton>} /><Toolbar.Item render={<IconButton label="둘">2</IconButton>} /></Toolbar>);
    await page.getByRole('button', { name: '하나' }).click();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(page.getByRole('button', { name: '둘' })).toHaveFocus();
  });
});

describe('ResizeHandle', () => {
  function mountHandle(edge: 'left' | 'right') {
    const seen: number[] = [];
    const onCommit = vi.fn();
    function Demo() {
      const [width, setWidth] = useState(200);
      return (
        <div style={{ position: 'absolute', left: 300, width, height: 100 }}>
          <ResizeHandle label="너비" edge={edge} value={width} min={150} max={260} initialValue={200} onChange={(next) => { seen.push(next); setWidth(next); }} onCommit={onCommit} />
        </div>
      );
    }
    mount(<Demo />);
    return { seen, onCommit, handle: page.getByRole('separator', { name: '너비' }) };
  }
  const drag = (handle: Element, moves: number[]) => {
    handle.setPointerCapture = () => undefined;
    const fire = (type: string, x: number) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: 5 }));
    fire('pointerdown', 500);
    for (const x of moves) fire('pointermove', x);
    fire('pointerup', moves.at(-1) ?? 500);
  };

  it('끄는 동안 바뀌고, 한도를 넘지 않고, 놓으면 한 번 저장한다', async () => {
    const { seen, onCommit, handle } = mountHandle('right');
    await expect.element(handle).toBeInTheDocument();
    drag(handle.element(), [520, 540, 900]);
    expect(seen).toEqual([220, 240, 260]);
    expect(onCommit.mock.calls).toEqual([[260]]);
  });

  it('누르기만 하면 저장하지 않고, 왼쪽 가장자리는 거꾸로 늘어난다', async () => {
    const { seen, onCommit, handle } = mountHandle('left');
    await expect.element(handle).toBeInTheDocument();
    drag(handle.element(), []);
    expect(onCommit).not.toHaveBeenCalled();
    drag(handle.element(), [480]);
    expect(seen).toEqual([220]);
  });

  it('화살표로 바꾸고 두 번 누르면 처음 크기가 된다', async () => {
    const { onCommit, handle } = mountHandle('right');
    await expect.element(handle).toBeInTheDocument();
    (handle.element() as HTMLElement).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onCommit).toHaveBeenLastCalledWith(216);
    await handle.dblClick();
    expect(onCommit).toHaveBeenLastCalledWith(200);
  });
});
