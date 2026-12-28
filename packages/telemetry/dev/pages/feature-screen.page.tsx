import { summarize } from '../../src/index';
import { observeBrowser, untilPainted } from '../../src/browser';
import { featurePage, wait, type T } from '../demo';

/** 화면을 붙잡는다 */
const block = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};

export default featurePage({
  order: 3,
  title: '화면의 반응',
  does: '화면을 오래 붙잡은 일, 누른 뒤 반응까지의 시간, 받는 곳이 없는 오류를 남기고, 글이 그려질 때까지 기다립니다.',
  cannot: 'React가 컴포넌트마다 쓴 시간은 재지 않습니다. 개발자 도구의 Performance 탭과 react-scan으로 봅니다.',
  ours: 'observeBrowser(telemetry) · untilPainted() · summarize(records)',
  original: 'web-vitals, PerformanceObserver',
  actions: [{ label: '화면 200ms 붙잡기', run: () => block(200) }],
  checks: [
    {
      title: '화면을 붙잡은 일이 하나씩 잡힌다',
      steps: '지켜보게 하고 화면을 120ms씩 두 번 붙잡는다.',
      async run(t: T) {
        const stop = observeBrowser(t.demo.telemetry);
        const long = () => t.demo.memory.getRecords().filter((record) => record.kind === 'metric' && record.name === 'web.long_task' && record.value >= 118 && record.at > startedAt);
        const startedAt = Date.now();
        await t.code('화면 120ms 붙잡기 두 번', async () => {
          for (let i = 0; i < 2; i += 1) await new Promise<void>((resolve) => setTimeout(() => (block(120), setTimeout(resolve, 100))));
        });
        await t.expect('두 번 모두 남는다', () => long().length, (count) => count >= 2);
        await wait(700);
        await t.expect('같은 일이 두 번 남지 않는다', () => long().length, (count) => count === 2);
        stop();
      },
    },
    {
      title: '글이 보일 때까지의 시간',
      steps: '바꾸고 나서 그려질 때까지 세 번 잰다.',
      async run(t: T) {
        await t.code('untilPainted()까지 세 번 재기', async () => {
          for (let i = 0; i < 3; i += 1) await t.demo.telemetry.measure('보일 때까지', async () => { document.body.toggleAttribute('data-touched'); await untilPainted(); });
        });
        await t.expect('이름마다 횟수와 가운데 값을 낸다', () => summarize(t.demo.memory.getRecords())[0], (row) => row?.count === 3 && row.medianMs > 0 && row.medianMs < 1000);
      },
    },
    {
      title: '개발자 도구에도 이름이 보인다',
      steps: 'userTimings를 켜고 잰다.',
      async run(t: T) {
        const seen: string[] = [];
        const observer = new PerformanceObserver((list) => seen.push(...list.getEntries().map(({ name }) => name)));
        observer.observe({ type: 'measure' });
        await t.code("measure('document.open', …)", () => t.demo.telemetry.measure('document.open', () => block(5)));
        await t.expect('Performance 탭이 읽는 곳에 남는다', () => seen.join(), (s) => s.includes('document.open'));
        observer.disconnect();
      },
    },
  ],
});
