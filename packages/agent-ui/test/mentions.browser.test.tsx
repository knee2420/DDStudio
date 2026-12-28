import 'design-kit/tokens/base.css';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createConversation } from '../src/headless/conversation';
import { AgentThread, AgentUiProvider } from '../src/react';

it('@ 멘션 목록에서 방향키로 내려가면 강조 항목이 보이도록 스크롤이 따라간다', async () => {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;padding-top:320px;';
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(() => {
    root.unmount();
    host.remove();
  });

  const conversation = createConversation({
    run: () => ({
      cancel: () => undefined,
      events: (async function* () {
        yield* [];
      })(),
    }),
  });
  const mentions = Array.from({ length: 40 }, (_, i) => ({
    id: `folder/file-${String(i).padStart(2, '0')}.md`,
    label: `file-${String(i).padStart(2, '0')}.md`,
    description: 'folder',
  }));

  root.render(
    <AgentUiProvider conversation={conversation}>
      <AgentThread mentions={mentions} />
    </AgentUiProvider>,
  );

  const input = page.getByLabelText('메시지 입력');
  await input.click();
  await userEvent.keyboard('@');
  await expect.element(page.getByRole('option', { name: /file-00\.md/ })).toBeVisible();

  for (let step = 0; step < 15; step += 1) {
    await userEvent.keyboard('{ArrowDown}');
  }

  await expect.poll(() => {
    const popover = host.querySelector<HTMLElement>('.agent-trigger');
    const highlighted = host.querySelector<HTMLElement>('.agent-trigger-item[data-highlighted]');
    if (!popover || !highlighted) return false;
    const popRect = popover.getBoundingClientRect();
    const itemRect = highlighted.getBoundingClientRect();
    return popover.scrollTop > 0 && itemRect.top >= popRect.top - 1 && itemRect.bottom <= popRect.bottom + 1;
  }).toBe(true);
});
