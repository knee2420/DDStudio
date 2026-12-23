import type { AgentPort, AgentUiEvent, Conversation } from '../src/index';
import { createConversation } from '../src/index';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 요청에 든 낱말로 흐름을 고르는 가짜 에이전트. "수정"은 승인, "오류"는 실패, "길게"는 오래 답한다. */
export function createFakeConversation(delayMs = 40): Conversation {
  let call = 0;
  const port: AgentPort = {
    run(prompt) {
      let cancelled = false;
      async function* events(): AsyncGenerator<AgentUiEvent, void> {
        const say = async function* (text: string): AsyncGenerator<AgentUiEvent> {
          for (const word of text.split(/(?<= )/)) {
            await wait(delayMs);
            if (cancelled) return;
            yield { type: 'text', delta: word };
          }
        };
        if (prompt.includes('오류')) {
          yield* say('확인해 볼게요. ');
          return yield { type: 'error', code: 'provider_failed', message: '모델에 연결하지 못했습니다' };
        }
        if (prompt.includes('길게')) yield* say('아주 긴 답변입니다. '.repeat(100));
        if (prompt.includes('수정')) {
          yield* say('기획서를 고치겠습니다. ');
          const callId = `call-${(call += 1)}`;
          const input = { path: '기획.md', content: '# 새 제목' };
          yield { type: 'tool_call', callId, name: 'write_note', input };
          const allowed = await conversation.requestApproval({ toolName: 'write_note', input });
          yield { type: 'tool_result', callId, name: 'write_note', result: allowed ? { ok: true, output: '저장함' } : { ok: false, error: '사용자가 거절했습니다' } };
          yield* say(allowed ? '제목을 바꿨습니다.' : '그대로 두었습니다.');
        } else if (!prompt.includes('길게')) {
          yield* say(`"${prompt}"에 대한 답변입니다.`);
        }
        yield cancelled ? { type: 'error', code: 'cancelled', message: '' } : { type: 'done' };
      }
      return { events: events(), cancel: () => void (cancelled = true) };
    },
  };
  const conversation = createConversation(port);
  return conversation;
}
