import { featurePage } from '../featurePage';

const queued = '.agent-queue-text';

export default featurePage({
  order: 11,
  title: 'Queue',
  does: '에이전트가 일하는 동안 보낸 메시지를 줄 세웠다가 차례로 보냅니다.',
  cannot: '하던 답 중간에 끼워 넣지는 못합니다. 「지금 보내기」는 하던 일을 멈추고 보냅니다. 앱을 끄면 줄은 사라집니다.',
  ours: 'conversation.submit · sendQueuedNow · removeQueued',
  original: 'QueueItemPrimitive (Text · Steer · Remove), ComposerPrimitive.Queue',
  prompts: ['길게 써줘', '안녕', '반가워'],
  checks: [
    {
      title: '끝나면 차례로 보낸다',
      steps: '"생각하고 하나"를 보내고 바로 "둘", "셋"을 보낸다.',
      async run(t) {
        await t.ask('생각하고 하나');
        await t.ask('둘');
        await t.ask('셋');
        await t.expect('셋 모두 순서대로 간다', () => t.demo.runs.map((r) => r.prompt).join(), (s) => s === '생각하고 하나,둘,셋');
        await t.expect('줄이 빈다', () => t.all(queued).length, (n) => n === 0);
        await t.idle();
        await t.expect('메시지가 겹쳐 보이지 않는다', () => t.all('[data-role=user]').length, (n) => n === 3);
      },
    },
    {
      title: '멈추면 줄은 남고 저절로 보내지 않는다',
      steps: '"길게 써줘" 다음에 "둘"을 줄 세우고 「멈추기」를 누른다.',
      async run(t) {
        await t.ask('길게 써줘');
        await t.ask('둘');
        await t.click('멈추기');
        await t.expect('멈춘 표시가 남는다', () => t.text('.agent-note'), (s) => s.includes('멈췄습니다'));
        await t.expect('줄에 남아 있다', () => t.text(queued), (s) => s === '둘');
        await t.expect('아직 보내지 않았다', () => t.demo.runs.length, (n) => n === 1);
        await t.click('줄에서 빼기');
        await t.expect('빼면 사라진다', () => t.all(queued).length, (n) => n === 0);
      },
    },
    {
      title: '「지금 보내기」는 하던 일을 멈추고 먼저 보낸다',
      steps: '"길게 써줘" 다음에 "둘", "셋"을 줄 세우고 "셋"의 「지금 보내기」를 누른다.',
      async run(t) {
        await t.ask('길게 써줘');
        await t.ask('둘');
        await t.ask('셋');
        await t.click('지금 보내기');
        await t.expect('셋, 둘 순서로 간다', () => t.demo.runs.map((r) => r.prompt).join(), (s) => s === '길게 써줘,셋,둘');
      },
    },
  ],
});
