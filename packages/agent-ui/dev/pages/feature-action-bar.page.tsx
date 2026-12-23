import { featurePage } from '../featurePage';

let feedback: string[] = [];

export default featurePage({
  order: 4,
  title: 'ActionBar',
  does: '메시지 아래에 복사, 고치기, 다시 만들기, 좋아요·싫어요, 읽어 주기, Markdown으로 내보내기 단추를 둡니다.',
  cannot: '평가를 저장하지는 않습니다. 앱에 알려 주기만 합니다. 읽어 주기는 이 컴퓨터에 설치된 목소리를 쓰므로 자동 시험에서는 단추만 확인합니다.',
  ours: 'AgentUiProvider의 onFeedback · speech',
  original: 'ActionBarPrimitive (Copy · Edit · Reload · FeedbackPositive · FeedbackNegative · Speak · ExportMarkdown)',
  prompts: ['안녕', '길게 써줘'],
  prepare: ({ conversation }) => {
    feedback = [];
    void conversation().send('안녕');
  },
  provider: { speech: true, onFeedback: (_, value) => void feedback.push(value) },
  checks: [
    {
      title: '단추는 답이 끝난 뒤에 나온다',
      steps: '"길게 써줘"를 보내고 답이 들어오는 동안과 끝난 뒤를 비교한다.',
      async run(t) {
        await t.idle();
        await t.ask('길게 써줘');
        await t.expect('들어오는 동안에는 없다', () => !!t.button('다시 만들기'), (found) => !found);
        await t.idle();
        for (const name of ['복사', '다시 만들기', '좋아요', '싫어요', '읽어 주기', 'Markdown으로 내보내기']) {
          await t.expect(`「${name}」 단추가 있다`, () => !!t.button(name));
        }
      },
    },
    {
      title: '보낸 메시지를 고쳐 다시 보낸다',
      steps: '「고치기」를 누르고 글을 바꿔 「다시 보내기」를 누른다.',
      async run(t) {
        await t.idle();
        await t.click('고치기');
        await t.expect('원래 글이 들어 있다', () => t.all('[aria-label="보낸 메시지 고치기"]').map((el) => (el as HTMLTextAreaElement).value).join(), (s) => s === '안녕');
        await t.type('반가워', '보낸 메시지 고치기');
        await t.click('다시 보내기');
        await t.idle();
        await t.expect('고친 글로 답을 받는다', () => t.text('.agent-text'), (s) => s === '반가워 | "반가워"에 대한 답변입니다.');
      },
    },
    {
      title: '평가를 앱에 알린다',
      steps: '「싫어요」를 누른다.',
      async run(t) {
        await t.idle();
        await t.click('싫어요');
        await t.expect('앱이 받는다', () => feedback.join(), (s) => s === 'negative');
        await t.expect('누른 표시가 남는다', () => t.all('.agent-feedback[data-submitted]').length, (n) => n === 1);
      },
    },
  ],
});
