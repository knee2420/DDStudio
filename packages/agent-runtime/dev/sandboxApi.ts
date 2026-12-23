import { devApi } from 'dev-book/server';
import { z } from 'zod';
import { createAgentRuntime, defineTool, type AgentEvent, type AgentRun } from '../src/index';
import { createGoogleAdkProvider } from '../src/providers/google-adk/index';
import { createScriptedProvider, type ScriptStep } from '../src/providers/scripted/index';
import { ScriptedLlm } from './scriptedLlm';

const SCRIPT: ScriptStep[] = [
  { text: ['메모를 ', '읽어 ', '볼게요. '], delayMs: 120 },
  { call: { name: 'read_note', input: { path: '기획.md' } } },
  { text: ['제목을 ', '고치겠습니다. '], delayMs: 120 },
  { call: { name: 'write_note', input: { path: '기획.md', content: '# 새 제목' } } },
  { text: ['끝났습니다.'], delayMs: 120 },
];

export interface RuntimeView {
  events: AgentEvent[];
  running: boolean;
  approval: { toolName: string; input: unknown } | null;
  note: string;
}

export const runtimeSandboxApi = () =>
  devApi({
    base: '/api/runtime',
    create() {
      let note = '# 옛 제목';
      let events: AgentEvent[] = [];
      let current: AgentRun | undefined;
      let approval: { toolName: string; input: unknown; answer: (ok: boolean) => void } | undefined;
      const runtime = createAgentRuntime({
        // ADK 쪽도 정해진 답을 주는 모델을 끼워 실제 실행 흐름만 확인한다
        providers: [createScriptedProvider(SCRIPT), createGoogleAdkProvider({ model: new ScriptedLlm(SCRIPT) })],
        approve: ({ toolName, input }) => new Promise((answer) => (approval = { toolName, input, answer })),
        tools: [
          defineTool({ name: 'read_note', description: '메모를 읽는다', input: z.object({ path: z.string() }), effect: 'read', run: () => note }),
          defineTool({
            name: 'write_note',
            description: '메모를 고친다',
            input: z.object({ path: z.string(), content: z.string() }),
            effect: 'write',
            run: ({ content }) => void (note = content),
          }),
        ],
      });
      return {
        dispose: runtime.cancelAll,
        handlers: {
          view: (): RuntimeView => ({
            events,
            running: current !== undefined,
            approval: approval ? { toolName: approval.toolName, input: approval.input } : null,
            note,
          }),
          run: ({ providerId }: { providerId: string }) => {
            if (current) throw new Error('이미 실행 중입니다');
            events = [];
            approval = undefined;
            note = '# 옛 제목';
            const run = (current = runtime.run({ providerId, sessionId: crypto.randomUUID(), prompt: '제목을 고쳐줘' }));
            void (async () => {
              for await (const event of run.events) events.push(event);
              approval = undefined;
              current = undefined;
            })();
          },
          cancel: () => current?.cancel(),
          answer: ({ ok }: { ok: boolean }) => {
            approval?.answer(ok);
            approval = undefined;
          },
        },
      };
    },
  });
