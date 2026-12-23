import type { BookPage } from 'dev-book';
import { useState } from 'react';
import { createConversation, type AgentUiEvent, type Conversation } from '../../src/index';
import { AgentThread, AgentUiProvider, TaskPanel } from '../../src/react';
import '../dev.css';

/** 이벤트를 흘려보낸 뒤 그대로 멈춘 대화 */
function frozen(events: AgentUiEvent[], approval?: { toolName: string; input: unknown }): Conversation {
  const conversation = createConversation({
    run: () => ({
      cancel: () => {},
      events: (async function* () {
        yield* events;
        if (approval) void conversation.requestApproval(approval);
        if (events.at(-1)?.type !== 'error') await new Promise(() => {});
      })(),
    }),
  });
  void conversation.send('기획서 제목을 고쳐줘');
  return conversation;
}
const call: AgentUiEvent = { type: 'tool_call', callId: 'c1', name: 'write_note', input: { path: '기획.md' } };
const STATES: Record<string, () => Conversation> = {
  '생각하는 중': () => frozen([]),
  '승인 대기': () => frozen([{ type: 'text', delta: '제목을 고치겠습니다.' }, call], { toolName: 'write_note', input: { path: '기획.md' } }),
  '도구 실패': () => frozen([call, { type: 'tool_result', callId: 'c1', name: 'write_note', result: { ok: false, error: '파일이 바뀌었습니다' } }]),
  '실행 실패': () => frozen([{ type: 'error', code: 'provider_failed', message: '모델에 연결하지 못했습니다' }]),
};

function State({ label, make }: { label: string; make: () => Conversation }) {
  const [conversation] = useState(make);
  return (
    <section aria-label={label}>
      <strong>{label}</strong>
      <div className="agent-demo" style={{ height: 300 }}>
        <AgentUiProvider conversation={conversation}>
          <AgentThread />
          <TaskPanel />
        </AgentUiProvider>
      </div>
    </section>
  );
}

export default {
  group: '대화',
  order: 2,
  title: 'States',
  badge: '4 상태',
  exportPath: 'agent-ui/react',
  description: '기다림·승인·실패 화면을 멈춘 채로 봅니다.',
  render: () => Object.entries(STATES).map(([label, make]) => <State key={label} label={label} make={make} />),
} satisfies BookPage;
