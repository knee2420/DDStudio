import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { ObservableValue } from '../../../base/common/observable';
import { ContextKey, IContextKeyService } from '../../contextkey/common/contextkey';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IWorkbenchChannel } from '../../ipc/common/channels';
import type { IContractChannel } from '../../ipc/common/ipc';
import { catalog } from '../common/catalog';
import { BlockedError, EntitlementChanged, GetEntitlement, IEntitlementService, nameOfFeature, type Blocked, type EntitlementState } from '../common/entitlement';
import { FEATURES, type Feature, type Limit } from '../common/features';

/** 이름표마다 「쓸 수 있는 때」에서 `feature.comments`처럼 쓴다 */
const KEYS = Object.keys(FEATURES).map((name) => [name, new ContextKey<boolean>(`feature.${name}`, false)] as const);
/** 본체의 답이 오기 전에는 막혀 있다 */
const NOTHING: EntitlementState = { plan: catalog.plans[0]!.id, signedIn: false, features: [], limits: {}, needs: {} };

class EntitlementService extends Disposable implements IEntitlementService {
  readonly state = new ObservableValue<EntitlementState>(NOTHING);
  private readonly blocked = this.register(new Emitter<Blocked>());
  readonly onDidBlock = this.blocked.event;

  constructor(channel: IContractChannel, contextKeys: IContextKeyService) {
    super();
    const accept = (state: EntitlementState) => {
      this.state.set(state);
      for (const [name, key] of KEYS) contextKeys.set(key, state.features.includes(name));
    };
    let isKnown = false;
    this.register(channel.on(EntitlementChanged, ({ state }) => {
      isKnown = true;
      accept(state);
    }));
    // 그사이 바뀐 소식이 먼저 왔으면 그것이 새것이다
    void channel.call(GetEntitlement, {}).then(({ state }) => void (isKnown || accept(state)), onUnexpectedError);
  }

  has(feature: Feature): boolean {
    return this.state.get().features.includes(feature);
  }
  require(feature: Feature): void {
    if (this.has(feature)) return;
    this.explain(feature);
    throw new BlockedError(this.describe(feature));
  }
  explain(name: Feature | Limit): void {
    this.blocked.fire(this.describe(name));
  }
  private describe(name: Feature | Limit): Blocked {
    const { needs, signedIn, limits } = this.state.get();
    const max = limits[name];
    // 개수는 지금보다 많이 가질 수 있는 가장 낮은 요금제를 알린다
    const roomier = max === undefined || max === null ? null : catalog.plans.find((plan) => { const next = plan.limits[name]; return next === null || (next ?? 0) > max; })?.id ?? null;
    return { name, title: nameOfFeature(name), needs: needs[name] ?? roomier, signedIn };
  }
}
registerSingleton(IEntitlementService, EntitlementService, [IWorkbenchChannel, IContextKeyService]);
