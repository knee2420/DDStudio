import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../src/tokens/base.css';
import '../src/tokens/document.css';
import '../src/presets/default.css';
import '../src/presets/editorial.css';
import '../src/presets/compact.css';
import '../src/prose/prose.css';
import { Button } from '../src/core/inputs/button';
import { Checkbox } from '../src/core/inputs/checkbox';
import { Select } from '../src/core/inputs/select';
import { Tabs } from '../src/core/layout/tabs';

const roots: Array<{ unmount: () => void; container: HTMLElement }> = [];

function mount(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  root.render(node);
  roots.push({ unmount: () => root.unmount(), container });
  return container;
}

afterEach(() => {
  delete document.documentElement.dataset.kit;
  delete document.documentElement.dataset.theme;
  while (roots.length > 0) {
    const item = roots.pop()!;
    item.unmount();
    item.container.remove();
  }
});

describe('design-kit 핵심 조각 및 멀티 프리셋 검사', () => {
  test('Select(검색형): 열고 검색어로 필터링한 뒤 선택한다', async () => {
    function Harness() {
      const [value, setValue] = useState('python');
      return (
        <div>
          <Select
            ariaLabel="코드 언어"
            searchable
            searchPlaceholder="언어 검색"
            value={value}
            onValueChange={setValue}
            options={[
              { value: 'python', label: 'python' },
              { value: 'rust', label: 'rust' },
              { value: 'typescript', label: 'typescript' },
            ]}
          />
          <output data-testid="selected">{value}</output>
        </div>
      );
    }

    mount(<Harness />);
    await userEvent.click(page.getByRole('combobox', { name: '코드 언어' }));
    const search = page.getByPlaceholder('언어 검색');
    await expect.element(search).toBeVisible();
    await userEvent.fill(search, 'type');
    await userEvent.click(page.getByRole('option', { name: 'typescript' }));
    await expect.element(page.getByTestId('selected')).toHaveTextContent('typescript');
  });

  test('Checkbox & Tabs & Button: 상태와 탭이 정상 전환된다', async () => {
    function Harness() {
      const [checked, setChecked] = useState(false);
      const [pressed, setPressed] = useState(false);
      return (
        <div>
          <Checkbox label="제안 모드" checked={checked} onCheckedChange={setChecked} />
          <Tabs
            items={[
              { value: 'a', label: '첫째', content: <p>내용 A</p> },
              { value: 'b', label: '둘째', content: <p>내용 B</p> },
            ]}
          />
          <Button pressed={pressed} onClick={() => setPressed((prev) => !prev)}>
            굵게
          </Button>
          <output data-testid="checked">{String(checked)}</output>
        </div>
      );
    }

    mount(<Harness />);
    await userEvent.click(page.getByRole('checkbox'));
    await expect.element(page.getByTestId('checked')).toHaveTextContent('true');

    await userEvent.click(page.getByRole('tab', { name: '둘째' }));
    await expect.element(page.getByText('내용 B')).toBeVisible();

    const btn = page.getByRole('button', { name: '굵게' });
    await userEvent.click(btn);
    await expect.element(btn).toHaveAttribute('aria-pressed', 'true');
  });

  test('멀티 프리셋 전환: 같은 Prose h1이 default / editorial / compact에서 다른 크기를 갖는다', async () => {
    const container = mount(
      <div className="dd-prose">
        <h1>제목 스펙 테스트</h1>
      </div>,
    );
    await expect.element(page.getByRole('heading', { name: '제목 스펙 테스트' })).toBeVisible();
    const h1 = container.querySelector('h1')!;

    document.documentElement.dataset.kit = 'default';
    const defaultSize = parseFloat(getComputedStyle(h1).fontSize);

    document.documentElement.dataset.kit = 'editorial';
    const editorialSize = parseFloat(getComputedStyle(h1).fontSize);

    document.documentElement.dataset.kit = 'compact';
    const compactSize = parseFloat(getComputedStyle(h1).fontSize);

    expect(editorialSize).toBeGreaterThan(defaultSize);
    expect(defaultSize).toBeGreaterThan(compactSize);
  });
});
