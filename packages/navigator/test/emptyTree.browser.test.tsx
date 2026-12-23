import 'design-kit/tokens';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { TreeProvider } from '../src/index';
import { TreeView } from '../src/react';

// 문구가 DOM에는 있어도 스크롤 아래로 밀려 안 보일 수 있어, 화면 안에 있는지까지 본다
it('불러오는 중과 비어 있음을 스크롤 없이 보여 준다', async () => {
  let answer!: (items: []) => void;
  const provider: TreeProvider = { getChildren: () => new Promise((resolve) => (answer = resolve)) };
  const host = document.body.appendChild(document.createElement('div'));
  host.style.height = '200px';
  const root = createRoot(host);
  root.render(<TreeView provider={provider} label="문서" empty="아직 문서가 없습니다" />);

  await expect.element(page.getByRole('status').last()).toBeInViewport({ ratio: 1 });
  answer([]);
  await expect.element(page.getByText('아직 문서가 없습니다')).toBeInViewport({ ratio: 1 });
  const scroll = host.querySelector('.dd-nav-tree-scroll')!;
  expect(scroll.scrollHeight).toBe(scroll.clientHeight);
  root.unmount();
  host.remove();
});
