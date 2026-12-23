import { featurePage } from '../featurePage';

const answer = '[data-role=assistant] .agent-text';

export default featurePage({
  order: 5,
  title: 'BranchPicker',
  does: '다시 만들거나 고쳐 보내도 이전 것을 지우지 않습니다. 1 / 2 단추로 오가며 비교합니다.',
  cannot: '에이전트의 기억까지 되돌리지는 못합니다. 되돌려야 한다고 알려 주면(rewound) agent-runtime이 맞춰야 합니다.',
  ours: 'conversation.regenerate · edit · showBranch',
  original: 'BranchPickerPrimitive (Previous · Number · Count · Next)',
  prompts: ['안녕'],
  prepare: ({ conversation }) => void conversation().send('제목 지어줘'),
  checks: [
    {
      title: '다시 만든 답과 이전 답을 오간다',
      steps: '「다시 만들기」를 누른 뒤 「이전 답변」을 누른다.',
      async run(t) {
        await t.idle();
        await t.click('다시 만들기');
        await t.idle();
        await t.expect('둘째 답이 보인다', () => t.text(answer), (s) => s.endsWith('(2번째)'));
        await t.expect('2 / 2로 표시한다', () => t.text('.agent-branches span'), (s) => s === '2 / 2');
        await t.click('이전 답변');
        await t.expect('첫 답으로 돌아간다', () => t.text(answer), (s) => s === '"제목 지어줘"에 대한 답변입니다.');
        await t.expect('1 / 2로 표시한다', () => t.text('.agent-branches span'), (s) => s === '1 / 2');
      },
    },
    {
      title: '이전 답에서 이어 가면 에이전트에게 알린다',
      steps: '다시 만든 뒤 첫 답으로 돌아가 새 글을 보낸다.',
      async run(t) {
        await t.idle();
        await t.click('다시 만들기');
        await t.idle();
        await t.click('이전 답변');
        await t.ask('이어서');
        await t.idle();
        await t.expect('기억을 되돌리라고 알린다', () => t.demo.runs.at(-1)?.context.rewound);
        await t.expect('보이는 대화만 넘긴다', () => t.demo.runs.at(-1)!.context.history.length, (n) => n === 2);
      },
    },
  ],
});
