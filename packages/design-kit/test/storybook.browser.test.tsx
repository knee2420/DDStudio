import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { App } from '../dev/App';
import { setDensity, setTheme } from '../src/tokens';

describe('design-kit Storybook page', () => {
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

  it('renders Storybook sidebar, theme/density toggles, search, and story stage', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<App />);

    await expect.poll(() => host.querySelectorAll('.dk-nav-item').length).toBeGreaterThanOrEqual(35);

    const search = host.querySelector('input[placeholder="컴포넌트 검색..."]') as HTMLInputElement;
    // Button과, 같은 바탕(@base-ui/react/button)을 쓰는 Pressable
    await userEvent.fill(search, 'Button');
    await expect.poll(() => host.querySelectorAll('.dk-nav-item').length).toBe(2);

    await userEvent.click(host.querySelector('.dk-nav-item')!);
    await expect.poll(() => host.querySelector('.dk-stage')?.textContent?.includes('저장하기')).toBe(true);

    const themeBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('테마:'))!;
    await userEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    const densityBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('밀도:'))!;
    await userEvent.click(densityBtn);
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');

    await userEvent.fill(search, 'Spinner');
    await expect.poll(() => host.querySelectorAll('.dk-nav-item').length).toBe(1);
    await userEvent.click(host.querySelector('.dk-nav-item')!);
    await expect.poll(() => host.textContent?.includes('확장 · 추가 구현 가능 기능')).toBe(true);
    expect(host.textContent).toContain('3단계 크기 · status ARIA 역할');
  });
});
