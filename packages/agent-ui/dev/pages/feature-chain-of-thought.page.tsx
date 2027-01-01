import { featurePage } from '../featurePage';

const box = '.agent-thought';

export default featurePage({
  order: 7,
  title: 'ChainOfThought',
  does: '답하기 전의 생각을 접어 두고, 누르면 펼쳐 보입니다.',
  cannot: '생각을 보내 주지 않는 에이전트에서는 나오지 않습니다. 도구 실행은 놓치면 안 되므로 여기에 접어 넣지 않고 따로 보입니다.',
  ours: "이벤트 { type: 'reasoning', delta }",
  original: 'MessagePrimitive.GroupedParts로 생각만 묶음. ChainOfThoughtPrimitive는 도구까지 함께 접어서 쓰지 않음',
  prompts: ['생각해보고 답해줘', '생각하고 기획서 수정'],
  checks: [
    {
      title: '접혀 있다가 누르면 펼쳐진다',
      steps: '"생각해보고 답해줘"를 보내고 「생각한 과정」을 누른다.',
      async run(t) {
        await t.ask('생각해보고 답해줘');
        await t.expect('생각하는 동안 알린다', () => t.text(`${box} [aria-expanded]`), (s) => s === '생각하는 중');
        await t.idle();
        await t.expect('끝나면 이름이 바뀐다', () => t.text(`${box} [aria-expanded]`), (s) => s === '생각한 과정');
        const visible = () => !!t.all(`${box} .agent-text`)[0]?.checkVisibility();
        await t.expect('접혀 있다', visible, (v) => !v);
        await t.act('「생각한 과정」 누르기', () => t.all(`${box} [aria-expanded]`)[0], (el) => el.click());
        await t.expect('펼쳐진다', visible);
        await t.expect('답과 섞이지 않는다', () => t.all('[data-role=assistant] > .agent-text').map((el) => el.textContent).join(), (s) => s.startsWith('"생각해보고'));
      },
    },
    {
      title: '도구 실행은 접지 않는다',
      steps: '"생각하고 기획서 수정"을 보내고 허용한다.',
      async run(t) {
        await t.ask('생각하고 기획서 수정');
        await t.click('한 번 허용');
        await t.expect('도구가 바로 보인다', () => !!t.all('.agent-tool-card')[0]?.checkVisibility());
      },
    },
  ],
});
