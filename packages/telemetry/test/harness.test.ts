import { createAgentRuntime, defineTool } from 'agent-runtime';
import { createGoogleAdkProvider } from 'agent-runtime/providers/google-adk';
import type { BaseLlm } from '@google/adk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { measureAgent, recordEvaluation, summarizeAgentRun } from '../src/agent';
import { asyncContext, installGlobalTracing } from '../src/node';
import { setup, wait } from './helpers';

describe('하네스를 직접 재기', () => {
  it('에이전트, 보조, 모델, 도구, 승인, 평가를 한 흐름으로 재고 요약한다', async () => {
    const { telemetry, memory, path, span } = setup({ context: asyncContext() });
    const agent = measureAgent(telemetry);
    const ask = (input: number) => agent.model({ provider: 'gcp.gemini', model: 'gemini' }, async (call) => {
      await wait(10);
      call.firstChunk();
      await wait(5);
      call.usage({ input, output: 5, cached: 2 });
      call.finish('stop');
    });
    await agent.agent({ name: '작성', conversationId: 'c1' }, async (work) => {
      await agent.step('context', () => wait(1));
      await ask(10);
      // 도구 둘이 겹쳐서 돈다
      await Promise.all([agent.tool({ name: 'files.find' }, () => wait(30)), agent.tool({ name: 'web.read' }, () => wait(30).then(() => Promise.reject(new Error('막힘')))).catch(() => undefined)]);
      await agent.step('approval', () => wait(20));
      await agent.agent({ name: '검토' }, () => ask(20));
      recordEvaluation(work, { name: '본보기와 견주기', score: 0.8, label: 'pass', round: 2 });
    });
    expect(path('execute_tool files.find')).toBe('invoke_agent 작성 > execute_tool files.find');
    const summary = summarizeAgentRun(memory.getRecords(), span('invoke_agent 작성').traceId);
    expect(summary).toMatchObject({ modelCalls: 2, toolCalls: 2, failedTools: 1, agents: ['작성', '검토'], tokens: { input: 30, output: 10, cached: 4, reasoning: 0 }, evaluations: [{ name: '본보기와 견주기', score: 0.8, label: 'pass', round: 2 }] });
    // 겹친 시간은 한 번만 센다
    const tools = ['files.find', 'web.read'].map((name) => span(`execute_tool ${name}`).durationMs);
    expect(summary.toolMs).toBeLessThan((tools[0]! + tools[1]!) * 0.8);
    expect(summary.waitingMs).toBeGreaterThan(15);
    expect(summary.firstChunkMs).toBeGreaterThan(5);
  });
});

describe('Google ADK가 스스로 잰 것 받기', () => {
  const own = setup({ service: 'agent', context: asyncContext() });
  let uninstall = () => {};
  beforeAll(() => void (uninstall = installGlobalTracing(own.telemetry)));
  afterAll(() => uninstall());

  it('ADK를 고치지 않아도 모델, 도구, 토큰이 우리 흐름 안에 놓인다', { timeout: 40_000 }, async () => {
    const adk = await import('@google/adk');
    class Scripted extends adk.BaseLlm {
      constructor() {
        super({ model: 'scripted' });
      }
      async *generateContentAsync({ contents }: Parameters<BaseLlm['generateContentAsync']>[0]) {
        const isDone = contents.some((content) => content.parts?.some((part) => part.functionResponse));
        yield (isDone
          ? { content: { role: 'model', parts: [{ text: '끝' }] }, usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } }
          : { content: { role: 'model', parts: [{ functionCall: { name: 'read_note', args: { path: '비밀 계획.md' } } }] }, usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 2 } }) as never;
      }
      connect(): never {
        throw new Error();
      }
    }
    const runtime = createAgentRuntime({
      providers: [createGoogleAdkProvider({ model: new Scripted() as BaseLlm })],
      tools: [defineTool({ name: 'read_note', description: '메모 읽기', input: z.object({ path: z.string() }), effect: 'read', run: () => own.telemetry.measure('ipc files.read', () => wait(150).then(() => '비밀 본문')) })],
    });
    const types: string[] = [];
    for await (const event of own.telemetry.measureStream('agent.task', {}, () => runtime.run({ providerId: 'google-adk', sessionId: 's', prompt: '비밀 부탁' }).events)) {
      if (event.type !== 'usage') types.push(event.type);
    }
    expect(types).toEqual(['tool_call', 'tool_result', 'text', 'done']);

    const task = own.span('agent.task');
    expect(new Set(own.spans().map(({ traceId }) => traceId))).toEqual(new Set([task.traceId]));
    expect(own.path('execute_tool read_note')).toMatch(/^agent\.task > .*invoke_agent assistant > execute_tool read_note$/);
    expect(own.path('ipc files.read')).toMatch(/invoke_agent assistant > .*ipc files\.read$/);
    expect(summarizeAgentRun(own.memory.getRecords(), task.traceId)).toMatchObject({ modelCalls: 2, toolCalls: 1, tokens: { input: 20, output: 5 }, agents: ['assistant'] });
    // ADK의 모델 span은 도구가 끝날 때까지 열려 있지만, 모델 시간에는 넣지 않는다
    const { modelMs, toolMs } = summarizeAgentRun(own.memory.getRecords(), task.traceId);
    expect(toolMs).toBeGreaterThan(140);
    expect(modelMs).toBeLessThan(140);
    // 나눈 글은 ADK가 처음부터 남기지 않는다
    expect(JSON.stringify(own.memory.getRecords())).not.toContain('비밀');
  });
  it('한 프로세스에 두 번 이으면 알린다', () => {
    expect(() => installGlobalTracing(setup().telemetry)).toThrow('이미');
  });
});
