import type { Dictation } from '../../src/react';
import { featurePage } from '../featurePage';

/** 마이크 대신 정해 둔 말을 흘려보낸다 */
const fakeDictation: Dictation = {
  listen(on) {
    const timers = [
      setTimeout(() => on.text('회의록', false), 200),
      setTimeout(() => on.text('회의록을 정리해줘', true), 500),
    ];
    return { stop: () => timers.forEach(clearTimeout) };
  },
};
let ran: string[] = [];

export default featurePage({
  order: 3,
  title: 'Composer',
  does: '글을 쓰고 보냅니다. /로 명령을, @로 대상을 고르고, 말로도 쓸 수 있습니다.',
  cannot: '말을 글로 바꾸는 엔진은 들어 있지 않습니다. 앱이 정해서 넘겨야 하며, 여기서는 가짜 말을 씁니다. / 와 @ 목록은 assistant-ui가 아직 실험 기능으로 표시한 것을 씁니다.',
  ours: 'AgentThread의 commands · mentions, AgentUiProvider의 dictation',
  original: 'ComposerPrimitive (Input · Send · Cancel · TriggerPopover · Dictate)',
  prepare: () => void (ran = []),
  provider: { dictation: fakeDictation },
  composer: {
    commands: [
      { id: 'summary', label: '요약', description: '열린 문서를 요약합니다', run: () => void ran.push('요약') },
      { id: 'translate', label: '번역', description: '고른 글을 번역합니다', run: () => void ran.push('번역') },
    ],
    mentions: [
      { id: 'plan', label: '기획.md', description: '문서' },
      { id: 'budget', label: '예산.xlsx', description: '문서' },
    ],
  },
  checks: [
    {
      title: '엔터로 보내고 입력칸을 비운다',
      steps: '글을 쓰고 엔터를 누른다. 빈칸만 있을 때도 눌러 본다.',
      async run(t) {
        await t.ask('   ');
        await t.expect('빈칸은 보내지 않는다', () => t.demo.runs.length, (n) => n === 0);
        await t.ask('안녕');
        await t.expect('에이전트가 받는다', () => t.demo.runs[0]?.prompt ?? '', (s) => s === '안녕');
        await t.expect('입력칸이 빈다', () => (t.all('[aria-label="메시지 입력"]')[0] as HTMLTextAreaElement).value, (s) => s === '');
      },
    },
    {
      title: '/ 로 명령을 고른다',
      steps: '/번 을 치고 엔터를 누른다.',
      async run(t) {
        await t.type('/');
        await t.expect('명령 두 개가 나온다', () => t.all('.agent-trigger-item').length, (n) => n === 2);
        await t.type('/번');
        await t.expect('맞는 것만 남는다', () => t.text('.agent-trigger-item'), (s) => s.startsWith('번역') && !s.includes('요약'));
        await t.press('Enter');
        await t.expect('명령이 실행된다', () => ran.join(), (s) => s === '번역');
        await t.expect('글로 보내지는 않는다', () => t.demo.runs.length, (n) => n === 0);
      },
    },
    {
      title: '@ 로 대상을 넣는다',
      steps: '@예 를 치고 엔터를 누른다.',
      async run(t) {
        await t.type('@예');
        await t.expect('맞는 것이 나온다', () => t.text('.agent-trigger-item'), (s) => s.startsWith('예산.xlsx'));
        await t.press('Enter');
        await t.expect('이름이 글에 들어간다', () => (t.all('[aria-label="메시지 입력"]')[0] as HTMLTextAreaElement).value.trim(), (s) => s === '@예산.xlsx');
      },
    },
    {
      title: '받아쓴 말이 입력칸에 들어간다',
      steps: '마이크 단추를 누르고 잠시 뒤 끝낸다.',
      async run(t) {
        await t.click('받아쓰기');
        await t.expect('확정된 말만 남는다', () => (t.all('[aria-label="메시지 입력"]')[0] as HTMLTextAreaElement).value, (s) => s === '회의록을 정리해줘');
        await t.click('받아쓰기 끝내기');
        await t.expect('다시 시작할 수 있다', () => !!t.button('받아쓰기'));
      },
    },
  ],
});
