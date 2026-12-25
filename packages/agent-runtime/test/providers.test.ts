import { describe, expect, it } from 'vitest';
import { ScriptedLlm } from '../dev/scriptedLlm';
import { createAgentRuntime } from '../src/index';
import { createGoogleAdkProvider } from '../src/providers/google-adk/index';
import { createScriptedProvider } from '../src/providers/scripted/index';
import { PROVIDER_CASES } from '../src/testkit/index';

// ADK를 처음 불러오는 데 시간이 걸린다
describe.each([
  { id: 'scripted', make: createScriptedProvider },
  { id: 'google-adk', make: (script: Parameters<typeof createScriptedProvider>[0]) => createGoogleAdkProvider({ model: new ScriptedLlm(script) }) },
])('$id: 공통 시험', ({ make }) => {
  it.each(PROVIDER_CASES)('$name', { timeout: 40_000 }, ({ script, check }) => check(make(script)));
});

it('google-adk: 같은 세션의 이전 대화를 모델에 함께 보낸다', { timeout: 40_000 }, async () => {
  const seen: string[] = [];
  class Spy extends ScriptedLlm {
    override generateContentAsync(...args: Parameters<ScriptedLlm['generateContentAsync']>) {
      seen.push(args[0].contents.map((c) => c.parts?.map((p) => p.text).join('')).join('|'));
      return super.generateContentAsync(...args);
    }
  }
  const runtime = createAgentRuntime({ providers: [createGoogleAdkProvider({ model: new Spy([{ text: ['네'] }]) })] });
  for (const prompt of ['첫 질문', '둘째 질문']) {
    for await (const _ of runtime.run({ providerId: 'google-adk', sessionId: 's', prompt }).events);
  }
  expect(seen).toEqual(['첫 질문', '첫 질문|네|둘째 질문']);
});

it.skipIf(!process.env['GEMINI_API_KEY'])('실제 Gemini 응답 (GEMINI_API_KEY가 있을 때만)', { timeout: 40_000 }, async () => {
  const provider = createGoogleAdkProvider({ model: 'gemini-4-hydrogen', apiKey: process.env['GEMINI_API_KEY'] });
  const types: string[] = [];
  for await (const e of createAgentRuntime({ providers: [provider] }).run({ providerId: 'google-adk', sessionId: 's', prompt: '한 단어로 인사해줘' }).events) types.push(e.type);
  expect(types.at(-1)).toBe('done');
});
