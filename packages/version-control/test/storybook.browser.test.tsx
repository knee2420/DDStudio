import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { App } from '../dev/App';

describe('version-control Storybook console', () => {
  let root: Root | null = null;

  beforeEach(() => {
    root?.unmount();
    root = null;
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.remove('dark');
  });

  afterEach(() => {
    root?.unmount();
    root = null;
    document.body.innerHTML = '';
  });

  it('simulates agent checkpoint, dirty restore conflict, multi-diff pages, and theme switch', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<App />);

    await expect.poll(() => host.textContent?.includes('cp-0001')).toBe(true);

    const agentBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('에이전트 수정 1회 시뮬레이션'),
    )!;
    await userEvent.click(agentBtn);
    await expect.poll(() => host.textContent?.includes('cp-0002')).toBe(true);
    expect(host.textContent).toContain('moved');
    expect(host.textContent).toContain('archive/notes.md');

    const dirtyBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('로컬 미저장 변경 발생시키기'),
    )!;
    await userEvent.click(dirtyBtn);
    await expect.poll(() => host.textContent?.includes('modified_since_checkpoint')).toBe(true);

    const nav = (label: string) =>
      Array.from(host.querySelectorAll('.vc-nav-item')).find((b) => b.textContent?.includes(label))!;

    await userEvent.click(nav('Text · Word Diff'));
    await expect.poll(() => host.textContent?.includes('인라인 단어(Word) 하이라이트')).toBe(true);

    await userEvent.click(nav('Outline (.outline) Diff'));
    await expect.poll(() => host.textContent?.includes('completed_toggled')).toBe(true);

    await userEvent.click(nav('Frontmatter 속성 Diff'));
    await expect.poll(() => host.textContent?.includes('owner')).toBe(true);

    await userEvent.click(nav('JSON Path Diff'));
    await expect.poll(() => host.textContent?.includes('sidebar.leftWidth')).toBe(true);

    await userEvent.click(nav('3-Way 충돌 병합'));
    await expect.poll(() => host.textContent?.includes('충돌 1건 발생')).toBe(true);

    const themeBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('테마:'))!;
    await userEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
