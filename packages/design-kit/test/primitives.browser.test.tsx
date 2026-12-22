import '../src/tokens/base.css';
import type { ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { CommandPalette } from '../src/core/composite/command-palette';
import { Tree, type TreeNodeData } from '../src/core/composite/tree';
import { Badge } from '../src/core/display/badge';
import { Button } from '../src/core/inputs/button';
import { Checkbox } from '../src/core/inputs/checkbox';
import { Select } from '../src/core/inputs/select';
import { Switch } from '../src/core/inputs/switch';
import { Toggle, ToggleGroup } from '../src/core/inputs/toggle';
import { Tabs } from '../src/core/layout/tabs';
import { Dialog } from '../src/core/overlays/dialog';
import { Menu } from '../src/core/overlays/menu';
import { Toast } from '../src/core/overlays/toast';
import { setDensity, setTheme } from '../src/tokens';

const mountedRoots: Root[] = [];

function mount(ui: ReactElement): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  mountedRoots.push(root);
  root.render(ui);
  return host;
}

describe('design-kit browser primitives', () => {
  beforeEach(() => {
    while (mountedRoots.length) mountedRoots.pop()!.unmount();
    document.body.innerHTML = '';
    setTheme('light');
    setDensity('default');
  });

  afterEach(() => {
    while (mountedRoots.length) mountedRoots.pop()!.unmount();
    document.body.innerHTML = '';
  });

  it('Button handles click and respects disabled', async () => {
    const onClick = vi.fn();
    const host = mount(
      <div>
        <Button variant="primary" onClick={onClick}>실행</Button>
        <Button disabled onClick={onClick}>잠김</Button>
      </div>,
    );
    await expect.poll(() => host.querySelectorAll('button').length).toBe(2);
    const [enabled, locked] = Array.from(host.querySelectorAll('button'));
    await userEvent.click(enabled);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(locked.disabled).toBe(true);
  });

  it('ToggleGroup and Switch update ARIA and data states', async () => {
    const host = mount(
      <div>
        <ToggleGroup defaultValue={['bold']}>
          <Toggle value="bold">굵게</Toggle>
          <Toggle value="italic">기울임</Toggle>
        </ToggleGroup>
        <Switch aria-label="제안 모드" />
        <Checkbox aria-label="동의" />
      </div>,
    );
    await expect.poll(() => host.querySelector('[role="switch"]')).toBeTruthy();
    const sw = host.querySelector('[role="switch"]') as HTMLElement;
    const cb = host.querySelector('[role="checkbox"]') as HTMLElement;
    await userEvent.click(sw);
    await userEvent.click(cb);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(cb.getAttribute('aria-checked')).toBe('true');
  });

  it('Select opens popup and selects option', async () => {
    const onChange = vi.fn();
    const host = mount(
      <Select.Root defaultValue="ts" onValueChange={onChange}>
        <Select.Trigger aria-label="언어">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.List>
                <Select.Item value="ts">TypeScript</Select.Item>
                <Select.Item value="md">Markdown</Select.Item>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>,
    );
    await expect.poll(() => host.querySelector('button')).toBeTruthy();
    await userEvent.click(host.querySelector('button')!);
    await expect.poll(() => document.body.querySelector('[role="option"]')).toBeTruthy();
    const options = Array.from(document.body.querySelectorAll('[role="option"]'));
    await userEvent.click(options[1]!);
    expect(onChange).toHaveBeenCalled();
  });

  it('Dialog opens and closes cleanly', async () => {
    const host = mount(
      <Dialog.Root>
        <Dialog.Trigger render={<Button>열기</Button>} />
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport>
            <Dialog.Popup>
              <Dialog.Title>설정</Dialog.Title>
              <Dialog.Close render={<Button>닫기</Button>} />
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>,
    );
    await expect.poll(() => host.querySelector('button')).toBeTruthy();
    await userEvent.click(host.querySelector('button')!);
    await expect.poll(() => document.body.querySelector('[role="dialog"]')).toBeTruthy();
    const closeBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent === '닫기')!;
    await userEvent.click(closeBtn);
    await expect.poll(() => document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('Menu opens and activates item, Tabs switches active panel', async () => {
    const onMenu = vi.fn();
    const host = mount(
      <div>
        <Menu.Root>
          <Menu.Trigger render={<Button>메뉴</Button>} />
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item onClick={onMenu}>복제</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <Tabs.Root defaultValue="a">
          <Tabs.List>
            <Tabs.Tab value="a">첫째</Tabs.Tab>
            <Tabs.Tab value="b">둘째</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="a">패널 A</Tabs.Panel>
          <Tabs.Panel value="b">패널 B</Tabs.Panel>
        </Tabs.Root>
      </div>,
    );
    await expect.poll(() => host.querySelector('button')).toBeTruthy();
    await userEvent.click(host.querySelector('button')!);
    await expect.poll(() => document.body.querySelector('[role="menuitem"]')).toBeTruthy();
    await userEvent.click(document.body.querySelector('[role="menuitem"]')!);
    expect(onMenu).toHaveBeenCalledTimes(1);

    const tabs = host.querySelectorAll('[role="tab"]');
    await userEvent.click(tabs[1]!);
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
  });

  it('Toast renders live notification and CommandPalette invokes action', async () => {
    const onSelect = vi.fn();
    function Demo() {
      const toast = Toast.useToastManager();
      return (
        <div>
          <Badge variant="success">OK</Badge>
          <Button onClick={() => toast.add({ title: '완료됨' })}>알림</Button>
          <CommandPalette defaultOpen items={[{ id: 'run', label: '실행하기', onSelect }]} />
        </div>
      );
    }
    const host = mount(
      <Toast.Provider>
        <Demo />
        <Toast.Portal>
          <Toast.Viewport>
            <Toast.List />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>,
    );
    await expect.poll(() => document.body.textContent?.includes('실행하기')).toBe(true);
    const cmdItem = Array.from(document.body.querySelectorAll('.dd-cmdk-item'))[0] as HTMLElement;
    await userEvent.click(cmdItem);
    expect(onSelect).toHaveBeenCalledTimes(1);

    const alertBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === '알림')!;
    await userEvent.click(alertBtn);
    await expect.poll(() => document.body.textContent?.includes('완료됨')).toBe(true);
  });

  it('Tree renders hierarchy and theme helpers update root attributes', async () => {
    const nodes: Record<string, TreeNodeData> = {
      root: { id: 'root', label: 'Root', children: ['src'] },
      src: { id: 'src', label: 'src', children: ['btn'] },
      btn: { id: 'btn', label: 'Button.tsx' },
    };
    const onSelect = vi.fn();
    const host = mount(<Tree rootId="root" nodes={nodes} initialExpandedItems={['src']} onSelect={onSelect} />);
    await expect.poll(() => host.textContent?.includes('Button.tsx')).toBe(true);
    const leaf = Array.from(host.querySelectorAll('[role="treeitem"]')).find((el) => el.textContent?.includes('Button.tsx'))!;
    await userEvent.click(leaf);
    expect(onSelect).toHaveBeenCalledWith(['btn']);

    setTheme('dark');
    setDensity('compact');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
  });
});
