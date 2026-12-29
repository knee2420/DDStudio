import { createEntitlements, type EntitlementProvider } from 'entitlement';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { IAuthHostService } from '../../auth/common/auth';
import { devPlanOf } from '../../auth/node/devAccounts';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IWindowChannel } from '../../ipc/common/channels';
import { catalog } from '../common/catalog';
import { BlockedError, EntitlementChanged, GetEntitlement, IEntitlementHostService, nameOfFeature, type EntitlementState } from '../common/entitlement';
import { FEATURES, LIMITS, type Feature, type Limit } from '../common/features';

/**
 * 계정마다의 요금제를 아는 곳. 우리 서버가 생기면 `entitlement/providers/signed`로 바꾼다.
 * 지금은 개발용 계정만 안다. 그 밖의 계정은 바탕 요금제다
 */
const accountPlans: EntitlementProvider = {
  id: 'account',
  load: async (subject) => ({ grant: { subject, plan: devPlanOf(subject.user) ?? catalog.plans[0]!.id, policies: [], issuedAt: Date.now(), validUntil: null } }),
};

class EntitlementHostService extends Disposable implements IEntitlementHostService {
  private readonly changed = this.register(new Emitter<void>());
  readonly onDidChange = this.changed.event;
  private readonly entitlements = createEntitlements({ catalog, provider: accountPlans });
  ready: Promise<void>;

  constructor(channel: IWindowChannel, private readonly auth: IAuthHostService) {
    super();
    this.register(toDisposable(() => this.entitlements.dispose()));
    this.register(toDisposable(this.entitlements.subscribe(() => {
      // 요금제를 묻는 동안의 바탕 요금제는 답이 아니다
      if (this.entitlements.getView().isLoading) return;
      this.changed.fire();
      channel.notify(EntitlementChanged, { state: this.describe() });
    })));
    const follow = async () => {
      await auth.ready;
      const { identity } = auth.current();
      await this.entitlements.setSubject(identity && { user: identity.userId, team: identity.team?.id ?? null });
    };
    this.ready = follow();
    this.ready.catch(onUnexpectedError);
    this.register(auth.onDidChange(() => {
      this.ready = follow();
      this.ready.catch(onUnexpectedError);
    }));
    this.register(channel.handle(GetEntitlement, async () => {
      await this.ready;
      return { state: this.describe() };
    }));
  }

  has(feature: Feature): boolean {
    return this.entitlements.check(feature).allowed;
  }
  require(feature: Feature): void {
    this.demand(feature, this.entitlements.check(feature));
  }
  requireRoom(limit: Limit, used: number): void {
    this.demand(limit, this.entitlements.checkLimit(limit, used));
  }
  private demand(name: Feature | Limit, decision: ReturnType<typeof this.entitlements.check>): void {
    if (decision.allowed) return;
    const { denial } = decision;
    throw new BlockedError({ name, title: nameOfFeature(name), needs: 'needs' in denial ? denial.needs : null, signedIn: this.auth.current().identity !== null });
  }

  private describe(): EntitlementState {
    const features = Object.keys(FEATURES);
    const denied = features.flatMap((name) => {
      const decision = this.entitlements.check(name);
      return decision.allowed ? [] : [[name, 'needs' in decision.denial ? decision.denial.needs : null] as const];
    });
    const blocked = new Set(denied.map(([name]) => name));
    return {
      plan: this.entitlements.getView().plan,
      signedIn: this.auth.current().identity !== null,
      features: features.filter((name) => !blocked.has(name)),
      limits: Object.fromEntries(Object.keys(LIMITS).map((name) => [name, this.entitlements.maxOf(name)])),
      needs: Object.fromEntries(denied),
    };
  }
}
registerSingleton(IEntitlementHostService, EntitlementHostService, [IWindowChannel, IAuthHostService]);
