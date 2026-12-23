import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { setTheme } from 'design-kit/tokens';
import { App } from '../dev/App';

describe('filesystem Engine Storybook & Sandbox Console', () => {
  let root: Root | null = null;

  beforeEach(() => {
    root?.unmount();
    root = null;
    document.body.innerHTML = '';
    window.location.hash = '';
    setTheme('light');
  });

  afterEach(() => {
    root?.unmount();
    root = null;
    document.body.innerHTML = '';
  });

  it('tests Sandbox write, external conflict simulation, and navigates core pages', async () => {
    const host = document.createElement('div');
    host.style.height = '850px';
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<App />);

    await expect.poll(() => host.textContent?.includes('README.md')).toBe(true);
    await expect.poll(() => (host.querySelector('textarea') as HTMLTextAreaElement | null)?.value.includes('Memory Sandbox')).toBe(true);

    const simBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('외부 수정 시뮬레이션'))!;
    await userEvent.click(simBtn);
    await expect.poll(() => host.textContent?.includes('external')).toBe(true);

    const saveBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('저장 (expectedVersion 검증)'))!;
    await userEvent.click(saveBtn);
    await expect.poll(() => host.textContent?.includes('[CONFLICT]')).toBe(true);

    const search = host.querySelector('input[placeholder="페이지 검색..."]') as HTMLInputElement;
    await userEvent.fill(search, 'PathGuard');
    await expect.poll(() => host.querySelectorAll('.fs-nav-item').length).toBe(1);
    await userEvent.click(host.querySelector('.fs-nav-item')!);
    await expect.poll(() => host.textContent?.includes('specs/layout.md')).toBe(true);

    const themeBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('테마:'))!;
    await userEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
