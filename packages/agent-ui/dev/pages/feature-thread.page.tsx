import { featurePage } from '../featurePage';

export default featurePage({
  order: 1,
  title: 'Thread',
  does: '메시지를 차례로 보이고, 새 글이 들어오면 따라 내려갑니다. 위를 읽고 있으면 따라가지 않습니다.',
  cannot: '아주 긴 대화에서 보이는 부분만 그리지는 않습니다. 메시지를 모두 그립니다.',
  ours: 'AgentThread',
  original: 'ThreadPrimitive (Root · Viewport · Messages · ScrollToBottom)',
  prompts: ['길게 써줘', '안녕'],
  checks: [
    {
      title: '새 글을 따라 내려간다',
      steps: '"길게 써줘"를 보내고 가만히 둔다.',
      async run(t) {
        await t.ask('길게 써줘');
        const box = () => t.all('.agent-viewport')[0]!;
        await t.expect('글이 화면보다 길어진다', () => box().scrollHeight - box().clientHeight, (n) => n > 50);
        await t.idle();
        await t.expect('맨 아래에 있다 (남은 거리 2px 이하)', () => Math.round(box().scrollHeight - box().clientHeight - box().scrollTop), (n) => n <= 2);
      },
    },
    {
      title: '위를 읽고 있으면 그대로 두고, 누르면 내려간다',
      steps: '긴 답이 끝난 뒤 맨 위로 올리고 「맨 아래로」를 누른다.',
      async run(t) {
        await t.ask('길게 써줘');
        await t.idle();
        const box = t.all('.agent-viewport')[0]!;
        await t.act('맨 위로 올리기', () => box, () => void (box.scrollTop = 0));
        await t.expect('「맨 아래로」 단추가 나온다', () => !!t.button('맨 아래로'));
        await t.expect('저절로 내려가지 않는다', () => box.scrollTop, (n) => n === 0);
        await t.click('맨 아래로');
        await t.expect('맨 아래로 간다', () => Math.round(box.scrollHeight - box.clientHeight - box.scrollTop), (n) => n <= 2);
      },
    },
  ],
});
