import { createAgentRuntime, defineTool, type AgentProvider, type ToolDefinition } from 'agent-runtime';
import type { FileSystemProvider } from 'filesystem';
import { StepError, type StepContext, type StepOrder } from 'orchestration';
import { z } from 'zod';
import type { BackgroundTasks } from '../../src/index';

/** 흉내 낸 모델이 차례로 부를 도구 */
export type Call = { tool: string; input: Record<string, unknown> };
export interface AgentInput {
  calls: Call[];
  /** 이만큼 한 뒤 모델이 실패한다 */
  failAfter?: number;
}

/** 모델 대신 시킨 말에 적힌 도구를 차례로 부른다. 도구, 허락, 취소는 진짜 실행기를 지난다 */
const scripted: AgentProvider = {
  id: 'scripted',
  async *run({ prompt, tools, signal }) {
    const { calls, failAfter = Infinity } = JSON.parse(prompt) as AgentInput;
    for (const [i, { tool: name, input }] of calls.entries()) {
      if (i >= failAfter) throw new Error('429 rate limit');
      signal.throwIfAborted();
      yield { type: 'tool_call', callId: `${i}`, name, input };
      const result = await tools.find((tool) => tool.name === name)!.call(input);
      yield { type: 'tool_result', callId: `${i}`, name, result };
      yield { type: 'usage', usage: { input: 80, output: 20 } };
      if (!result.ok) throw new Error(result.error);
    }
    yield { type: 'text', delta: `${calls.length}번 고침` };
  },
};

function fileTools(files: FileSystemProvider): ToolDefinition[] {
  return [
    defineTool({
      name: 'mark_line',
      description: '파일의 한 줄 끝에 글을 덧붙인다',
      effect: 'write',
      input: z.object({ path: z.string(), line: z.number(), text: z.string() }),
      async run({ path, line, text }) {
        const { content, version } = await files.readFile(path);
        await files.writeFile(path, content.split('\n').map((one, i) => (i === line ? `${one} ${text}` : one)).join('\n'), { expectedVersion: version });
        return '고침';
      },
    }),
    defineTool({
      name: 'create_file',
      description: '새 파일을 만든다',
      effect: 'write',
      input: z.object({ path: z.string(), text: z.string() }),
      run: async ({ path, text }) => (await files.writeFile(path, text, { createOnly: true })).path,
    }),
    defineTool({
      name: 'move',
      description: '파일이나 폴더를 옮긴다',
      effect: 'write',
      input: z.object({ from: z.string(), to: z.string() }),
      run: async ({ from, to }) => (await files.rename(from, to), to),
    }),
  ];
}

/** 오래 걸리는 도구. 앱이 꺼졌다 켜지면 전에 맡긴 것을 이어서 기다린다 */
const convertTool = (tasks: BackgroundTasks, owner: string, { signal, rest }: StepContext) =>
  defineTool({
    name: 'convert',
    description: '큰 자료를 변환한다. 끝날 때까지 기다린다',
    effect: 'read',
    input: z.object({}),
    async run() {
      const job = tasks.list().find((one) => one.owner === owner) ?? (await tasks.submit({ kind: 'convert', owner, input: { owner } }));
      // 기다리는 동안 다른 일이 돌 수 있게 자리를 내놓는다
      const { status, items } = await rest(() => tasks.wait(job.id, signal));
      if (status !== 'done') throw new Error(items[0]!.failure?.message ?? '변환하지 못했습니다');
      return tasks.result(items[0]!.id);
    },
  });

/** 일 하나를 에이전트에게 맡긴다 */
export async function runAgent(order: StepOrder, context: StepContext, files: FileSystemProvider | null, tasks: BackgroundTasks): Promise<string> {
  const { signal, spend } = context;
  const { calls, failAfter } = order.input as AgentInput;
  for (const { tool, input } of calls) {
    // 맡지 않은 폴더가 필요하면 먼저 묻는다
    if (tool !== 'widen') continue;
    const answer = await context.widen([{ path: input.path as string, mode: 'edit' }]);
    if (!answer.ok) throw new StepError('not_allowed', `${input.path}를 맡지 못했습니다 (${answer.reason})`);
  }
  const tools = [...(files ? fileTools(files) : []), convertTool(tasks, `${order.runId}/${order.stepId}`, context)];
  // 도구는 사본만 고친다. 원본에 합칠지는 orchestration이 정한다
  const runtime = createAgentRuntime({ providers: [scripted], approve: async () => true });
  const prompt = JSON.stringify({ calls: calls.filter(({ tool }) => tool !== 'widen'), failAfter } satisfies AgentInput);
  const run = runtime.run({ providerId: 'scripted', sessionId: `${order.runId}:${order.stepId}`, prompt, tools });
  signal.addEventListener('abort', run.cancel, { once: true });
  if (signal.aborted) run.cancel();
  let output = '';
  for await (const event of run.events) {
    if (event.type === 'text') output += event.delta;
    if (event.type === 'usage') spend({ tokens: event.usage.input + event.usage.output });
    if (event.type === 'error') throw new StepError(event.code, event.message);
  }
  signal.throwIfAborted();
  return output;
}
