import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import type { Stage } from '../src/index';
import { Demo, DemoView, type Context } from './demo';

export type T = Tester<Demo>;
export interface PipelineFeature extends Feature<Demo> {
  stages: () => Stage<Context>[];
}
export const featurePage = featurePages<Demo, PipelineFeature>({
  group: '기능과 시험',
  exportPath: 'pipeline',
  setup: (feature) => new Demo(feature.stages()),
  render: (demo) => <DemoView demo={demo} />,
  dispose: (demo) => demo.cancel(),
});

/** 한 일을 적기만 하는 단계 */
export const step = (name: string, more: Partial<Stage<Context>> = {}): Stage<Context> => ({ name, run: ({ log }: Context) => void log.push(name), ...more }) as Stage<Context>;
export const order = (t: T) => t.all('[data-stage] strong').map((el) => el.textContent).join(' → ');
export const did = (t: T) => t.text('[data-testid=log]').split('\n').join(' → ');
export const outcome = (t: T) => t.text('[data-testid=outcome]');
