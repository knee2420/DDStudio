import { featurePage } from '../featurePage';

export default featurePage({
  order: 2,
  title: 'Message',
  does: '글, 도구 실행, 붙인 파일, 인용, 멈춤과 실패를 메시지 하나 안에 순서대로 보입니다.',
  cannot: '글과 표의 모양은 Markdown 쪽에서 다룹니다. 바뀐 내용을 나란히 비교해 보이지는 못합니다.',
  ours: 'AgentThread 안에 포함',
  original: 'MessagePrimitive (Root · GroupedParts · Attachments · Quote)',
  prompts: ['안녕', '기획서 수정해줘', '오류 내기'],
  checks: [
    {
      title: '글과 도구 실행이 순서대로 보인다',
      steps: '"기획서 수정해줘"를 보내고 「한 번 허용」을 누른다.',
      async run(t) {
        await t.ask('기획서 수정해줘');
        await t.click('한 번 허용');
        await t.idle();
        await t.expect('글 → 도구(완료) → 글', () => t.text('[data-role=assistant] .agent-text, .agent-tool-card'), (s) => /고치겠습니다.*write_note.*완료.*바꿨습니다/.test(s));
      },
    },
    {
      title: '실패한 이유를 보인다',
      steps: '"오류 내기"를 보낸다.',
      async run(t) {
        await t.ask('오류 내기');
        await t.expect('이유가 빨간 글로 남는다', () => t.text('[role=alert]'), (s) => s.includes('모델에 연결하지 못했습니다'));
        await t.expect('실패 전에 온 글도 남는다', () => t.text('[data-role=assistant] .agent-text'), (s) => s.includes('확인해 볼게요'));
      },
    },
  ],
});
