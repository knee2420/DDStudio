import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { setDensity, setTheme } from 'design-kit/tokens';
import { App } from '../dev/App';

describe('workspace-layout Storybook & Dockview Demo', () => {
  let root: Root | null = null;

  beforeEach(() => {
    root?.unmount();
    root = null;
    document.body.innerHTML = '';
    window.location.hash = '';
    setTheme('light');
    setDensity('default');
  });

  afterEach(() => {
    root?.unmount();
    root = null;
    document.body.innerHTML = '';
  });

  it('renders live Dockview workspace, opens & splits tabs, switches theme and pages', async () => {
    const host = document.createElement('div');
    host.style.height = '900px';
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<App />);

    await expect.poll(() => host.textContent?.includes('architecture.md')).toBe(true);
    expect(host.textContent).toContain('api-guide.md');

    const newTabBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('+ 새 탭'))!;
    await userEvent.click(newTabBtn);
    await expect.poll(() => host.textContent?.includes('untitled-3.md')).toBe(true);

    const splitBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === '오른쪽 분할')!;
    await userEvent.click(splitBtn);
    await expect.poll(() => host.textContent?.includes('(분할)')).toBe(true);

    const themeBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('테마:'))!;
    await userEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    const search = host.querySelector('input[placeholder="페이지 검색..."]') as HTMLInputElement;
    await userEvent.fill(search, 'PanelRegistry');
    await expect.poll(() => host.querySelectorAll('.wl-nav-item').length).toBe(1);
    await userEvent.click(host.querySelector('.wl-nav-item')!);
    await expect.poll(() => host.textContent?.includes('테스트 패널 타입 동적 등록')).toBe(true);
  });
});
