import { featurePage } from '../featurePage';

export default featurePage({
  order: 8,
  title: 'SelectionToolbar',
  does: '답변의 글을 드래그하면 「인용」이 뜨고, 누르면 그 글을 붙여서 물을 수 있습니다.',
  cannot: '메시지 두 개에 걸쳐 고르면 뜨지 않습니다.',
  ours: 'Draft의 quote',
  original: 'SelectionToolbarPrimitive (Root · Quote), ComposerPrimitive.Quote, MessagePrimitive.Quote',
  prompts: ['안녕'],
  prepare: ({ conversation }) => void conversation().send('제목 지어줘'),
  checks: [
    {
      title: '고른 글을 인용해 묻는다',
      steps: '답변을 드래그하고 「인용」을 누른 뒤 글을 써서 보낸다.',
      async run(t) {
        await t.idle();
        await t.select('[data-role=assistant] .agent-text');
        await t.click('인용');
        await t.expect('입력창에 붙는다', () => t.text('.agent-composer .agent-quote'), (s) => s === '"제목 지어줘"에 대한 답변입니다.');
        await t.ask('이건 왜?');
        await t.idle();
        await t.expect('에이전트가 받는다', () => t.demo.runs.at(-1)?.context.quote?.text ?? '', (s) => s === '"제목 지어줘"에 대한 답변입니다.');
        await t.expect('보낸 메시지에 남는다', () => t.all('.agent-bubble .agent-quote').length, (n) => n === 1);
        await t.expect('입력창에서는 사라진다', () => t.all('.agent-composer .agent-quote').length, (n) => n === 0);
      },
    },
    {
      title: '붙인 인용을 뺀다',
      steps: '인용한 뒤 「인용 빼기」를 누른다.',
      async run(t) {
        await t.idle();
        await t.select('[data-role=assistant] .agent-text');
        await t.click('인용');
        await t.click('인용 빼기');
        await t.expect('사라진다', () => t.all('.agent-composer .agent-quote').length, (n) => n === 0);
      },
    },
  ],
});
