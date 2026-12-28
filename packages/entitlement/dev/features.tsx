import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { Demo, DemoView, type DemoOptions } from './demo';

export type T = Tester<Demo>;
interface PlanFeature extends Feature<Demo> {
  options: DemoOptions;
}
export const featurePage = featurePages<Demo, PlanFeature>({
  group: '요금제',
  exportPath: 'entitlement',
  setup: ({ options }) => new Demo(options),
  render: (demo) => <DemoView demo={demo} />,
  dispose: (demo) => demo.dispose(),
});

export const message = (t: T) => t.text('[data-testid=message]');
export const count = (t: T) => t.text('[data-testid=count]');
/** 열려 있는 기능들 */
export const open = (t: T) => t.all('[data-feature][data-open=true]').map((el) => el.dataset['feature']).join(' ');
