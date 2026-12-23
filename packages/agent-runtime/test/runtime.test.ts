import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAgentRuntime, defineTool, type AgentEvent, type AgentProvider } from '../src/index';
import { createScriptedProvider } from '../src/providers/scripted/index';

const collect = async (events: AsyncIterable<AgentEvent>) => {
  const all: AgentEvent[] = [];
  for await (const e of events) all.push(e);
  return all;
};
const writeTool = (run: () => void) => defineTool({ name: 'w', description: '', input: z.object({}), effect: 'write', run });

it('승인 방법을 주지 않으면 상태를 바꾸는 도구를 거절한다', async () => {
  const run = vi.fn();
  const runtime = createAgentRuntime({ providers: [createScriptedProvider([{ call: { name: 'w', input: {} } }])], tools: [writeTool(run)] });
  await collect(runtime.run({ providerId: 'scripted', sessionId: 's', prompt: 'p' }).events);
  expect(run).not.toHaveBeenCalled();
});

it('승인을 기다리다 취소하면, 나중에 승인해도 실행하지 않는다', async () => {
  const run = vi.fn();
  let approveLater = (_: boolean) => {};
  const runtime = createAgentRuntime({
    providers: [createScriptedProvider([{ call: { name: 'w', input: {} } }])],
    tools: [writeTool(run)],
    approve: () => new Promise((resolve) => (approveLater = resolve)),
  });
  const agentRun = runtime.run({ providerId: 'scripted', sessionId: 's', prompt: 'p' });
  setTimeout(() => agentRun.cancel(), 20);
  expect((await collect(agentRun.events)).at(-1)).toMatchObject({ type: 'error', code: 'cancelled' });
  approveLater(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(run).not.toHaveBeenCalled();
});

it('취소에 반응하지 않는 provider도 바로 끝낸다', async () => {
  const stuck: AgentProvider = { id: 'stuck', run: () => ({ [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }) }) };
  const runtime = createAgentRuntime({ providers: [stuck] });
  const run = runtime.run({ providerId: 'stuck', sessionId: 's', prompt: 'p' });
  setTimeout(() => runtime.cancelAll(), 20);
  expect((await collect(run.events)).at(-1)).toMatchObject({ code: 'cancelled' });
});

it('같은 대화를 동시에 두 번 실행하지 않는다', async () => {
  const runtime = createAgentRuntime({ providers: [createScriptedProvider([{ text: ['가', '나'], delayMs: 20 }])] });
  const start = () => collect(runtime.run({ providerId: 'scripted', sessionId: 's', prompt: 'p' }).events);
  const [first, second] = await Promise.all([start(), start()]);
  expect(first.at(-1)).toEqual({ type: 'done' });
  expect(second).toMatchObject([{ type: 'error', code: 'busy' }]);
});

it('모르는 provider와 겹치는 이름을 알려 준다', async () => {
  const provider = createScriptedProvider([]);
  expect(() => createAgentRuntime({ providers: [provider, provider] })).toThrow(/같은 이름/);
  const runtime = createAgentRuntime({ providers: [provider] });
  expect(await collect(runtime.run({ providerId: 'x', sessionId: 's', prompt: 'p' }).events)).toMatchObject([{ code: 'unknown_provider' }]);
});
