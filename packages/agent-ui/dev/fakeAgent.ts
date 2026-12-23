import type { AgentPort, AgentUiEvent, Conversation, RunContext } from '../src/index';
import { createConversation } from '../src/index';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const MARKDOWN_ANSWER = `## 1분기 일정

**"기획"**은 3~5일, **"개발"**은 7~9일 걸립니다. ~~외주~~ 대신 직접 합니다.

| 할 일 | 담당 | 비고 |
|---|---|---|
| 기획서 | 기획팀 | \`기획.md\` |
| 화면 | 개발팀 | [안내](https://example.com/guide) |

1. 초안 쓰기
2. 검토하기
   - 분량 줄이기

- [x] 자료 모으기
- [ ] 발표하기

> 일정은 바뀔 수 있습니다.

\`\`\`ts
const days = [3, 5];
if (days[0] < days[1]) {
  console.log('<b>그대로</b>');
}
\`\`\`

![일정 그림](https://example.com/plan.png)
`;

export interface FakeOptions {
  /** 낱말 하나를 내보내는 간격 */
  delayMs?: number | (() => number);
  /** 참인 동안 아무것도 내보내지 않는다 */
  held?: () => boolean;
  /** 화면이 에이전트에게 넘긴 것을 그대로 알려 준다 */
  onRun?: (prompt: string, context: RunContext) => void;
}

/** 요청에 든 낱말로 흐름을 고르는 가짜 에이전트. "수정"은 승인, "오류"는 실패, "길게"는 오래 답하고, "표"는 표와 코드로 답하고, "생각"은 생각한 과정을 먼저 보낸다. */
export function createFakeConversation({ delayMs = 40, held, onRun }: FakeOptions = {}): Conversation {
  const delay = () => (typeof delayMs === 'number' ? delayMs : delayMs());
  let call = 0;
  const asked = new Map<string, number>();
  const port: AgentPort = {
    run(prompt, context) {
      onRun?.(prompt, context);
      const { attachments, quote } = context;
      const turn = (asked.get(prompt) ?? 0) + 1;
      asked.set(prompt, turn);
      let cancelled = false;
      async function* events(): AsyncGenerator<AgentUiEvent, void> {
        const say = async function* (text: string, type: 'text' | 'reasoning' = 'text'): AsyncGenerator<AgentUiEvent> {
          const words = text.split(/(?<= )/);
          // 빨리 돌릴 때는 긴 글을 여러 낱말씩 보낸다
          const step = delay() < 20 && words.length > 100 ? 5 : 1;
          for (let i = 0; i < words.length; i += step) {
            do await wait(delay());
            while (held?.() && !cancelled);
            if (cancelled) return;
            yield { type, delta: words.slice(i, i + step).join('') };
          }
        };
        if (prompt.includes('오류')) {
          yield* say('확인해 볼게요. ');
          return yield { type: 'error', code: 'provider_failed', message: '모델에 연결하지 못했습니다' };
        }
        if (prompt.includes('생각')) yield* say('질문을 나눠 봅니다. 먼저 목적을 확인하고, 그다음 순서를 정합니다.', 'reasoning');
        if (attachments.length > 0) yield* say(`파일 ${attachments.length}개를 받았습니다: ${attachments.map((a) => a.name).join(', ')}. `);
        if (quote) yield* say(`인용한 글: “${quote.text}”. `);
        if (prompt.includes('길게')) yield* say(`${'아주 긴 답변입니다. '.repeat(5)}\n\n`.repeat(20));
        if (prompt.includes('표')) yield* say(MARKDOWN_ANSWER);
        else if (prompt.includes('수정')) {
          yield* say('기획서를 고치겠습니다. ');
          const callId = `call-${(call += 1)}`;
          const input = { path: '기획.md', content: '# 새 제목' };
          yield { type: 'tool_call', callId, name: 'write_note', input };
          const allowed = await conversation.requestApproval({ toolName: 'write_note', input });
          yield { type: 'tool_result', callId, name: 'write_note', result: allowed ? { ok: true, output: '저장함' } : { ok: false, error: '사용자가 거절했습니다' } };
          yield* say(allowed ? '제목을 바꿨습니다.' : '그대로 두었습니다.');
        } else if (prompt && !prompt.includes('길게')) {
          yield* say(`"${prompt}"에 대한 답변입니다.${turn > 1 ? ` (${turn}번째)` : ''}`);
        }
        yield cancelled ? { type: 'error', code: 'cancelled', message: '' } : { type: 'done' };
      }
      return { events: events(), cancel: () => void (cancelled = true) };
    },
  };
  const conversation = createConversation(port);
  return conversation;
}
