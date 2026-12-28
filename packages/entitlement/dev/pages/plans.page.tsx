import { featurePage, message, open } from '../features';

export default featurePage({
  order: 1,
  title: '요금제마다 열리는 기능',
  does: '요금제를 바꾸면 기능이 바로 열리고 잠깁니다. 잠긴 것은 숨기지 않고, 어느 요금제부터 되는지 함께 보입니다.',
  cannot: '기능을 직접 막지는 않습니다. 된다/안 된다만 답하고, 막는 일은 그 기능을 맡은 쪽이 합니다.',
  ours: "check('marking') → { allowed } 또는 { denial: { code, needs } }",
  original: '—',
  options: { features: ['ai', 'ai.parallel', 'marking', 'deck', 'comment', 'graph', 'doc.pdf'] },
  checks: [
    {
      title: '무료는 문서 작업만 된다',
      steps: '무료인 채로 AI에게 맡겨 본다.',
      async run(t) {
        await t.expect('PDF 보기만 열려 있다', () => open(t), (s) => s === 'doc.pdf');
        await t.click('AI에게 맡기기 쓰기');
        await t.expect('어느 요금제부터 되는지 알려 준다', () => message(t), (s) => s.includes('베이직부터'));
        await t.expect('일은 하지 않았다', () => t.demo.ran.length, (n) => n === 0);
      },
    },
    {
      title: '베이직부터 유료 기능이 모두 열린다',
      steps: '「베이직」을 누르고 마킹 표시를 쓴다.',
      async run(t) {
        await t.click('베이직');
        await t.expect('병렬 처리, 마킹, 덱, 코멘트, note-graph까지 열린다', () => open(t), (s) => s === 'ai ai.parallel marking deck comment graph doc.pdf');
        await t.click('마킹 표시 쓰기');
        await t.expect('바로 쓸 수 있다', () => t.demo.ran, (ran) => ran.join() === 'marking');
      },
    },
  ],
});
