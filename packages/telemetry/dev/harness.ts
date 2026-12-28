import { createAgentRuntime, defineTool } from 'agent-runtime';
import { createGoogleAdkProvider } from 'agent-runtime/providers/google-adk';
import { z } from 'zod';
import { createMemorySink, createTelemetry, type Carrier } from '../src/index';
import { measureAgent, recordEvaluation } from '../src/agent';
import { asyncContext, installGlobalTracing } from '../src/node';
import { ScriptedModel } from './scriptedModel';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const memory = createMemorySink();
const telemetry = createTelemetry({ service: 'agent 본체', context: asyncContext(), sinks: [memory] });
export const dispose = installGlobalTracing(telemetry);

/** 이음표를 받아 일을 하고, 그동안 잰 것을 돌려준다 */
export async function run({ carrier, approveMs }: { carrier: Carrier; approveMs: number }) {
  memory.clear();
  const agent = measureAgent(telemetry);
  const runtime = createAgentRuntime({
    providers: [createGoogleAdkProvider({ model: new ScriptedModel() })],
    approve: () => agent.step('approval', () => wait(approveMs).then(() => true)),
    tools: [
      defineTool({ name: 'files_find', description: '자료 찾기', input: z.object({ query: z.string() }), effect: 'read', run: () => telemetry.measure('index.search', () => wait(25).then(() => '3곳')) }),
      defineTool({ name: 'document_edit', description: '문서 고치기', input: z.object({ text: z.string() }), effect: 'write', run: () => telemetry.measure('document.write', () => wait(15).then(() => '고침')) }),
    ],
  });
  await telemetry.measure('agent.task', { parent: carrier }, async (task) => {
    await agent.step('context', { attributes: { files: 3 } }, () => wait(12));
    for await (const event of runtime.run({ providerId: 'google-adk', sessionId: crypto.randomUUID(), prompt: '매출을 고쳐줘' }).events) if (event.type === 'error') throw new Error(event.message);
    await agent.step('evaluation', () => wait(20).then(() => recordEvaluation(task, { name: '원문과 견주기', score: 0.9, label: 'pass', round: 1 })));
  });
  return memory.getRecords();
}
