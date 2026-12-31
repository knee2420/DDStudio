import 'design-kit/tokens/base.css';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { createConversation } from '../src/headless/conversation';
import type { AgentUiEvent } from '../src/headless/types';
import { AgentThread, AgentUiProvider } from '../src/react';

const LINES = 60;
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

it('답에 도구 줄이 쌓여도 바뀐 줄만 다시 그리고, 몰려온 글 조각은 한 번에 보인다', async () => {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;';
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(() => {
    root.unmount();
    host.remove();
  });
  const drawn = new Map<string, number>();
  const conversation = createConversation({
    run: () => ({
      cancel: () => undefined,
      events: (async function* (): AsyncGenerator<AgentUiEvent> {
        for (let i = 0; i < LINES; i += 1) {
          yield { type: 'tool_call', callId: `c${i}`, name: '읽기', input: null };
          await frame();
          yield { type: 'tool_result', callId: `c${i}`, name: '읽기', result: { ok: true, output: null } };
          await frame();
        }
        for (let i = 0; i < 500; i += 1) yield { type: 'text', delta: `${i} ` };
        yield { type: 'text', delta: '다 했습니다' };
        yield { type: 'done' };
      })(),
    }),
  });
  let told = 0;
  conversation.subscribe(() => void (told += 1));
  const renderTool = ({ callId, status }: { callId: string; status: string }) => {
    drawn.set(callId, (drawn.get(callId) ?? 0) + 1);
    return <p data-testid="line">{callId} {status}</p>;
  };
  root.render(<AgentUiProvider conversation={conversation} renderTool={renderTool}><AgentThread /></AgentUiProvider>);
  await expect.element(page.getByLabelText('메시지 입력')).toBeVisible();
  void conversation.send('해 줘');
  await expect.element(page.getByText(/499 다 했습니다/)).toBeVisible();
  expect(page.getByTestId('line').elements().map((line) => line.textContent)).toEqual(Array.from({ length: LINES }, (_, i) => `c${i} done`));
  expect(told).toBeGreaterThan(500);
  // 나타날 때, 끝날 때. 줄이 늘 때마다 다시 그리면 수십 번이 된다
  expect(Math.max(...drawn.values())).toBeLessThanOrEqual(4);
});
