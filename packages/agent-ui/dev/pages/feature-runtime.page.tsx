import { useSyncExternalStore } from 'react';
import { AgentThread } from '../../src/react';
import { featurePage } from '../featurePage';
import type { DemoHandle } from '../tester';

function Handoff({ demo }: { demo: DemoHandle }) {
  const { subscribe, getState } = demo.conversation();
  const { phase, queue } = useSyncExternalStore(subscribe, getState);
  const last = demo.runs.at(-1);
  return (
    <div className="ad-pane">
      <strong>에이전트가 받은 것</strong>
      <pre className="db-pre" data-testid="handoff">
        {last ? JSON.stringify({ prompt: last.prompt, history: last.context.history.map((m) => m.id), rewound: last.context.rewound }, null, 2) : '아직 없음'}
      </pre>
      <strong>화면의 상태</strong>
      <pre className="db-pre">{JSON.stringify({ phase, queue: queue.length, runs: demo.runs.length }, null, 2)}</pre>
    </div>
  );
}

export default featurePage({
  order: 13,
  title: 'Runtime',
  does: '화면과 에이전트를 잇습니다. 대화 내용은 우리 코드가 갖고, assistant-ui는 보여 주기만 합니다.',
  cannot: '에이전트를 직접 실행하지 않습니다. Claude Code 같은 CLI와는 agent-runtime이 이야기하고, 앱이 AgentPort로 이어 줍니다.',
  ours: 'createConversation(port) · AgentUiProvider',
  original: 'useExternalStoreRuntime · AssistantRuntimeProvider',
  prompts: ['안녕', '반가워', '기획서 수정해줘'],
  view: (demo, composer) => (
    <>
      <AgentThread {...composer} />
      <Handoff demo={demo} />
    </>
  ),
  checks: [
    {
      title: '앞의 대화를 함께 넘긴다',
      steps: '두 번 이어서 보낸다.',
      async run(t) {
        await t.ask('하나');
        await t.idle();
        await t.ask('둘');
        await t.idle();
        await t.expect('질문과 답 두 개가 앞에 있다', () => t.demo.runs[1]?.context.history.map((m) => m.role).join() ?? '', (s) => s === 'user,assistant');
        await t.expect('이어지는 대화라 되돌릴 것이 없다', () => t.demo.runs[1]?.context.rewound, (v) => v === false);
      },
    },
    {
      title: '거절하면 도구를 실행하지 않는다',
      steps: '"기획서 수정해줘"를 보내고 「거절」을 누른다.',
      async run(t) {
        await t.ask('기획서 수정해줘');
        await t.click('거절');
        await t.idle();
        await t.expect('실패로 남는다', () => t.demo.conversation().getState().tools.map((tool) => tool.status).join(), (s) => s === 'failed');
        await t.expect('에이전트가 거절을 안다', () => t.text('[data-role=assistant] .agent-text'), (s) => s.includes('그대로 두었습니다'));
      },
    },
    {
      title: '코드로 보내도 화면에 나온다',
      steps: '입력창을 쓰지 않고 conversation.send()를 부른다.',
      async run(t) {
        await t.demo.conversation().send('코드에서 보냄');
        await t.expect('답까지 보인다', () => t.text('.agent-text'), (s) => s.includes('"코드에서 보냄"에 대한 답변'));
      },
    },
  ],
});
