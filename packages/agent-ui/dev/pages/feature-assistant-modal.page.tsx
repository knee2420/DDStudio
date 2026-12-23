import { AgentModal } from '../../src/react';
import { featurePage } from '../featurePage';

export default featurePage({
  order: 12,
  title: 'AssistantModal',
  does: '다른 일을 하다가 구석의 단추로 대화창을 띄웁니다. 닫아도 에이전트는 계속 일합니다.',
  cannot: '창을 끌어 옮기거나 크기를 바꾸지는 못합니다.',
  ours: 'AgentModal',
  original: 'AssistantModalPrimitive (Root · Trigger · Content)',
  view: (_, composer) => (
    <div className="ad-pane">
      <h3>분기 기획서</h3>
      <p>문서를 보는 화면을 흉내 낸 것입니다. 오른쪽 아래 단추를 눌러 보세요.</p>
      <AgentModal {...composer} />
    </div>
  ),
  checks: [
    {
      title: '닫았다 열어도 하던 일이 이어진다',
      steps: '열어서 "길게 써줘"를 보내고, 닫았다가 다시 연다.',
      async run(t) {
        await t.expect('처음에는 닫혀 있다', () => t.all('.agent-modal').length, (n) => n === 0);
        await t.click('에이전트 열기');
        await t.ask('길게 써줘');
        await t.click('에이전트 닫기');
        await t.expect('닫힌다', () => t.all('.agent-modal').length, (n) => n === 0);
        await t.idle();
        await t.click('에이전트 열기');
        await t.expect('닫은 동안 온 답이 모두 있다', () => t.text('[data-role=assistant] .agent-text').match(/긴 답변/g)?.length ?? 0, (n) => n === 100);
      },
    },
  ],
});
