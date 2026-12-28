import { createPipeline } from 'pipeline';
import { measureStages, type Telemetry } from '../../src/index';
import { featurePage, rows, spanOf, wait, type T } from '../demo';

const open = (telemetry: Telemetry, parse: () => unknown = () => wait(30)) => {
  const stages = measureStages(telemetry);
  return createPipeline<object>({
    name: 'document.open',
    around: [stages.around],
    stages: [
      { name: 'read', run: () => wait(10) },
      { name: 'parse', run: (_, { id }) => stages.of(id)!.measure('markdown', parse) },
      { name: 'render', run: () => wait(20) },
    ],
  });
};
const fail = () => { throw new Error('읽을 수 없는 문단'); };

export default featurePage({
  order: 1,
  title: '걸린 시간 재기',
  does: '하는 일을 감싸 얼마나 걸렸는지 남기고, 무엇의 안에서 했는지 잇습니다. pipeline에 끼우면 모든 단계를 저절로 잽니다.',
  cannot: '화면에서는 await 뒤에 어디 안이었는지 저절로 알지 못합니다. 받은 measurement로 안쪽을 재면 이어집니다.',
  ours: 'measure(name, work) · measureStream · start · measureStages(telemetry).around',
  original: 'OpenTelemetry의 startActiveSpan',
  actions: [
    { label: '문서 열기', run: ({ telemetry }) => void open(telemetry).run({}) },
    { label: '실패하는 문서 열기', run: ({ telemetry }) => void open(telemetry, fail).run({}) },
  ],
  checks: [
    {
      title: 'pipeline의 단계가 저절로 잡힌다',
      steps: '문서를 열고 막대를 본다.',
      async run(t: T) {
        await t.code('measureStages를 끼운 pipeline 돌리기', () => open(t.demo.telemetry).run({}));
        await t.expect('단계와 그 안쪽이 순서대로 들여써진다', () => rows(t), (s) => s === 'document.open ·document.open.read ·document.open.parse ··markdown ·document.open.render');
        await t.expect('단계의 시간에는 안쪽의 시간이 들어 있다', () => { const inner = spanOf(t.demo, 'markdown')!.durationMs; return inner >= 25 && spanOf(t.demo, 'document.open.parse')!.durationMs >= inner; });
      },
    },
    {
      title: '실패한 곳과 까닭이 남는다',
      steps: '「실패하는 문서 열기」를 하고 실패한 막대를 누른다.',
      async run(t: T) {
        await t.code('실패하는 문서 열기', () => open(t.demo.telemetry, fail).run({}));
        await t.act('「markdown」 막대 누르기', () => t.all('.dd-tm-rows button').find((el) => el.textContent.startsWith('markdown')), (el) => el.click());
        await t.expect('까닭이 보인다', () => t.text('.dd-tm-details [role=alert]'), (s) => s.includes('읽을 수 없는 문단'));
        await t.expect('뒤의 단계는 시작하지 않았다', () => rows(t), (s) => !s.includes('render'));
      },
    },
    {
      title: '아직 끝나지 않은 것을 안다',
      steps: '끝나지 않는 일을 시작하고 running()을 본다.',
      async run(t: T) {
        await t.code("start('멈춘 일')", () => t.demo.telemetry.start('멈춘 일'));
        await t.expect('어디에 머물러 있는지 나온다', () => t.demo.telemetry.running().map(({ name }) => name).join(), (s) => s === '멈춘 일');
      },
    },
  ],
});
