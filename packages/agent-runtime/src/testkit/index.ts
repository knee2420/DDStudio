import { z } from 'zod';
import type { AgentEvent, AgentProvider } from '../contract/types';
import { createAgentRuntime } from '../core/runtime';
import { defineTool } from '../core/tools';
import type { ScriptStep } from '../providers/scripted/index';

/** 모든 provider가 통과해야 하는 공통 시험. 시험 도구와 무관하게 틀리면 던진다. */
export interface ProviderCase {
  name: string;
  script: ScriptStep[];
  check(provider: AgentProvider): Promise<void>;
}

function assertEqual(actual: unknown, expected: unknown, what: string) {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`${what}\n기대: ${b}\n실제: ${a}`);
}

function harness(provider: AgentProvider, approve = true) {
  const ran: string[] = [];
  const runtime = createAgentRuntime({
    providers: [provider],
    approve: async () => approve,
    tools: [
      defineTool({
        name: 'read_note',
        description: '메모를 읽는다',
        input: z.object({ path: z.string() }),
        effect: 'read',
        run: ({ path }) => (ran.push(`read ${path}`), { content: '메모 내용' }),
      }),
      defineTool({
        name: 'write_note',
        description: '메모를 고친다',
        input: z.object({ path: z.string() }),
        effect: 'write',
        run: ({ path }) => void ran.push(`write ${path}`),
      }),
    ],
  });
  return { runtime, ran, start: () => runtime.run({ providerId: provider.id, sessionId: 's1', prompt: '시작' }) };
}

async function collect(events: AsyncIterable<AgentEvent>) {
  const all: AgentEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}
const text = (events: AgentEvent[]) => events.map((e) => (e.type === 'text' ? e.delta : '')).join('');
const results = (events: AgentEvent[]) => events.flatMap((e) => (e.type === 'tool_result' ? [e.result] : []));

export const PROVIDER_CASES: ProviderCase[] = [
  {
    name: '글을 조각으로 보내고 두 번 보내지 않는다',
    script: [{ text: ['안녕', '하세요'] }],
    async check(provider) {
      const events = await collect(harness(provider).start().events);
      assertEqual(events, [{ type: 'text', delta: '안녕' }, { type: 'text', delta: '하세요' }, { type: 'done' }], '이벤트 순서');
    },
  },
  {
    name: '도구를 부르고 결과를 받아 이어서 답한다',
    script: [{ text: ['찾는 중. '] }, { call: { name: 'read_note', input: { path: 'a.md' } } }, { text: ['찾았어요'] }],
    async check(provider) {
      const { start, ran } = harness(provider);
      const events = await collect(start().events);
      assertEqual(ran, ['read a.md'], '실행한 도구');
      assertEqual(events.map((e) => e.type), ['text', 'tool_call', 'tool_result', 'text', 'done'], '이벤트 종류');
      assertEqual(results(events), [{ ok: true, output: { content: '메모 내용' } }], '도구 결과');
      const [call, result] = events.filter((e) => e.type === 'tool_call' || e.type === 'tool_result');
      assertEqual(call?.callId, result?.callId, 'callId 짝');
    },
  },
  {
    name: '거절하면 상태를 바꾸는 도구를 실행하지 않는다',
    script: [{ call: { name: 'write_note', input: { path: 'a.md' } } }, { text: ['알겠어요'] }],
    async check(provider) {
      const { start, ran } = harness(provider, false);
      const events = await collect(start().events);
      assertEqual(ran, [], '실행한 도구');
      assertEqual(results(events), [{ ok: false, error: '사용자가 거절했습니다' }], '도구 결과');
      assertEqual(text(events), '알겠어요', '이어진 답');
    },
  },
  {
    name: '모델이 틀린 입력을 주면 도구를 실행하지 않고 알려 준다',
    script: [{ call: { name: 'read_note', input: { path: 42 } } }, { text: ['다시 볼게요'] }],
    async check(provider) {
      const { start, ran } = harness(provider);
      const events = await collect(start().events);
      assertEqual(ran, [], '실행한 도구');
      assertEqual(results(events).map((r) => r.ok), [false], '도구 결과');
      assertEqual(events.at(-1), { type: 'done' }, '마지막 이벤트');
    },
  },
  {
    name: '도중에 취소하면 바로 멈추고, 같은 대화를 다시 실행할 수 있다',
    script: [{ text: Array.from({ length: 200 }, () => '가'), delayMs: 20 }],
    async check(provider) {
      const { start } = harness(provider);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const run = start();
        const events: AgentEvent[] = [];
        for await (const event of run.events) {
          events.push(event);
          if (events.length === 3) run.cancel();
        }
        assertEqual(events.at(-1), { type: 'error', code: 'cancelled', message: '취소했습니다' }, '마지막 이벤트');
        if (events.length > 5) throw new Error(`취소한 뒤에도 ${events.length}개를 보냈습니다`);
      }
    },
  },
  {
    name: 'provider가 실패하면 error 하나로 끝난다',
    script: [{ text: ['잠시만'] }, { fail: '연결이 끊겼습니다' }],
    async check(provider) {
      const last = (await collect(harness(provider).start().events)).at(-1);
      if (last?.type !== 'error' || last.code !== 'provider_failed' || !last.message.includes('연결이 끊겼습니다')) {
        throw new Error(`실패를 알리지 않았습니다: ${JSON.stringify(last)}`);
      }
    },
  },
];
