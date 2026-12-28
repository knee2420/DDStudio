import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useSyncExternalStore } from 'react';
import { createEntitlements, type Catalog, type Decision, type Policy } from '../src/index';
import { createFixedProvider } from '../src/providers/fixed/index';
import { CATALOG, FEATURE_LABEL, PLAN_LABEL } from './catalog';

export interface DemoOptions {
  plan?: string;
  catalog?: Catalog;
  /** 눌러 볼 기능들 */
  features?: readonly string[];
  /** 있으면 볼트 목록을 보인다 */
  vaults?: number;
  /** 있으면 팀 규칙 단추를 보인다 */
  policy?: Policy;
}

/** 막힌 까닭을 화면의 말로. 실제로는 앱이 갖는다 */
export function say(decision: Decision): string {
  if (decision.allowed) return '됩니다';
  const { denial } = decision;
  const needs = 'needs' in denial && denial.needs ? `${PLAN_LABEL[denial.needs]}부터 쓸 수 있습니다` : '이 요금표에는 되는 요금제가 없습니다';
  switch (denial.code) {
    case 'plan.required': return needs;
    case 'limit.reached': return `${denial.max}개까지입니다. 더 두려면 ${needs}`;
    case 'policy.denied': return '팀에서 막아 두었습니다';
    case 'name.unknown': return `모르는 이름입니다: ${denial.name}`;
  }
}

/** 기능과 볼트를 맡은 쪽 흉내. 하기 직전에 묻고, 된다고 할 때만 한다 */
export class Demo {
  readonly provider;
  readonly entitlements;
  vaults: string[];
  ran: string[] = [];
  message = '';
  isPolicyOn = false;
  private made = 0;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(readonly options: DemoOptions) {
    this.provider = createFixedProvider({ plan: options.plan ?? 'free' });
    this.entitlements = createEntitlements({ catalog: options.catalog ?? CATALOG, provider: this.provider });
    this.entitlements.subscribe(() => this.changed());
    this.vaults = Array.from({ length: options.vaults ?? 0 }, () => this.nextName());
    void this.entitlements.setSubject({ user: 'user-1', team: options.policy ? 'team-1' : null });
  }
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getVersion = () => this.version;
  private changed() {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
  private readonly nextName = () => `볼트 ${(this.made += 1)}`;

  setPlan(plan: string) {
    this.message = '';
    this.provider.set({ plan });
  }
  togglePolicy() {
    this.isPolicyOn = !this.isPolicyOn;
    this.provider.set({ policies: this.isPolicyOn ? [this.options.policy!] : [] });
  }
  use(name: string) {
    const decision = this.entitlements.check(name);
    if (decision.allowed) this.ran.push(name);
    this.message = `${FEATURE_LABEL[name] ?? name}: ${say(decision)}`;
    this.changed();
  }
  addVault() {
    const decision = this.entitlements.checkLimit('vault.count', this.vaults.length);
    if (decision.allowed) this.vaults = [...this.vaults, this.nextName()];
    this.message = decision.allowed ? '' : say(decision);
    this.changed();
  }
  removeVault(name: string) {
    this.vaults = this.vaults.filter((each) => each !== name);
    this.message = '';
    this.changed();
  }
  openVault(name: string) {
    this.message = `${name}을 열었습니다`;
    this.changed();
  }
  dispose() {
    this.entitlements.dispose();
  }
}

export function PlanBar({ plan, onPick }: { plan: string; onPick: (plan: string) => void }) {
  return (
    <div className="en-row" role="group" aria-label="요금제">
      {Object.entries(PLAN_LABEL).map(([id, label]) => (
        <Button key={id} size="sm" variant={id === plan ? 'primary' : 'outline'} aria-pressed={id === plan} onClick={() => onPick(id)}>{label}</Button>
      ))}
    </div>
  );
}

export function DemoView({ demo }: { demo: Demo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  const { entitlements, options } = demo;
  const max = entitlements.maxOf('vault.count');
  return (
    <div className="en-demo">
      <PlanBar plan={entitlements.getView().plan} onPick={(plan) => demo.setPlan(plan)} />
      {options.policy && <Button size="sm" onClick={() => demo.togglePolicy()}>{demo.isPolicyOn ? '팀 규칙 끄기' : '팀 규칙 켜기'}</Button>}
      {options.features && (
        <ul className="en-cards">
          {options.features.map((name) => {
            const decision = entitlements.check(name);
            return (
              <li key={name} data-feature={name} data-open={decision.allowed}>
                <strong>{FEATURE_LABEL[name] ?? name}</strong>
                <code>{name}</code>
                <span>{decision.allowed ? <Badge variant="success">열림</Badge> : <Badge variant="warning">잠김</Badge>}</span>
                <small>{say(decision)}</small>
                <Button size="sm" onClick={() => demo.use(name)}>{`${FEATURE_LABEL[name] ?? name} 쓰기`}</Button>
              </li>
            );
          })}
        </ul>
      )}
      {options.vaults !== undefined && (
        <section>
          <div className="en-row">
            <strong data-testid="count">{`볼트 ${demo.vaults.length} / ${max ?? '제한 없음'}`}</strong>
            <Button size="sm" variant="primary" onClick={() => demo.addVault()}>볼트 더하기</Button>
          </div>
          <ul className="en-vaults">
            {demo.vaults.map((name) => (
              <li key={name} data-vault={name}>
                {name}
                <Button size="xs" onClick={() => demo.openVault(name)}>{`${name} 열기`}</Button>
                <Button size="xs" variant="ghost" onClick={() => demo.removeVault(name)}>{`${name} 목록에서 빼기`}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p role="status" data-testid="message">{demo.message || '눌러 보세요'}</p>
    </div>
  );
}
