import { featurePage } from '../featurePage';

export default featurePage({
  order: 10,
  title: 'Suggestion',
  does: '빈 대화에서 무엇을 시킬 수 있는지 보기로 보여 주고, 누르면 바로 보냅니다.',
  cannot: '추천을 스스로 만들지는 않습니다. 앱이 정해서 넘깁니다.',
  ours: 'AgentUiProvider의 suggestions',
  original: 'SuggestionPrimitive (Trigger · Title · Description), ThreadPrimitive.Suggestions',
  provider: {
    suggestions: [
      { prompt: '열린 문서를 세 줄로 요약해줘', title: '문서 요약', description: '열린 문서를 세 줄로' },
      { prompt: '이번 주 할 일을 정리해줘' },
    ],
  },
  checks: [
    {
      title: '누르면 바로 보낸다',
      steps: '「문서 요약」을 누른다.',
      async run(t) {
        await t.expect('두 개가 보인다', () => t.text('.agent-suggestion strong'), (s) => s === '문서 요약 | 이번 주 할 일을 정리해줘');
        await t.act('「문서 요약」 누르기', () => t.all('.agent-suggestion')[0], (el) => el.click());
        await t.expect('적어 둔 글을 보낸다', () => t.demo.runs[0]?.prompt ?? '', (s) => s === '열린 문서를 세 줄로 요약해줘');
        await t.expect('대화가 시작되면 사라진다', () => t.all('.agent-suggestion').length, (n) => n === 0);
      },
    },
  ],
});
