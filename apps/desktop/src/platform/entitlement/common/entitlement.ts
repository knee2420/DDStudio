import { z } from 'zod';
import type { IObservable } from '../../../base/common/observable';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { AppError } from '../../ipc/common/appError';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';
import type { Event } from '../../../base/common/event';
import { planTitle } from './catalog';
import { FEATURES, LIMITS, type Feature, type Limit } from './features';

/** 지금 무엇이 되는지. 본체가 정하고 화면은 받기만 한다 */
export const EntitlementState = z.object({
  plan: z.string(),
  signedIn: z.boolean(),
  /** 되는 이름표 */
  features: z.array(z.string()),
  /** 가질 수 있는 수. null은 제한 없음 */
  limits: z.record(z.string(), z.number().nullable()),
  /** 막힌 이름표마다, 되는 가장 낮은 요금제 */
  needs: z.record(z.string(), z.string().nullable()),
});
export type EntitlementState = z.infer<typeof EntitlementState>;
export const GetEntitlement = defineRequest('workbench.entitlement.get', {}, { state: EntitlementState });
export const EntitlementChanged = defineNotice('workbench.entitlement.changed', { state: EntitlementState });

/** 요금제에 없어서 막혔다. 화면은 창으로 안내하므로 알림을 또 띄우지 않는다 */
export interface Blocked {
  name: Feature | Limit;
  title: string;
  needs: string | null;
  signedIn: boolean;
}
export const blockedMessage = ({ title, needs, signedIn }: Blocked): string =>
  `${title}: ${needs === null ? '지금은 쓸 수 없습니다' : `${planTitle(needs)}부터 됩니다`}${signedIn ? '' : '. 먼저 로그인하세요'}`;
export const nameOfFeature = (name: Feature | Limit): string => ({ ...FEATURES, ...LIMITS })[name];

export class BlockedError extends AppError {
  constructor(readonly blocked: Blocked) {
    super(blocked.signedIn ? 'needs_plan' : 'needs_sign_in', blockedMessage(blocked));
  }
}

/** 화면에서 묻는 곳. 단추를 막고 안내한다. 정말로 막는 것은 본체다 */
export const IEntitlementService = createServiceIdentifier<IEntitlementService>('entitlementService');
export interface IEntitlementService {
  readonly state: IObservable<EntitlementState>;
  readonly onDidBlock: Event<Blocked>;
  has(feature: Feature): boolean;
  /** 안 되면 안내하고 던진다 */
  require(feature: Feature): void;
  /** 막혔다고 안내만 한다 */
  explain(name: Feature | Limit): void;
}

/** 본체에서 막는 곳. 화면의 말은 믿지 않는다 */
export const IEntitlementHostService = createServiceIdentifier<IEntitlementHostService>('entitlementHostService');
export interface IEntitlementHostService {
  readonly onDidChange: Event<void>;
  /** 지금 로그인한 사람의 요금제를 알 때까지 */
  readonly ready: Promise<void>;
  has(feature: Feature): boolean;
  require(feature: Feature): void;
  /** used개가 있을 때 하나를 더해도 되는지. 안 되면 던진다 */
  requireRoom(limit: Limit, used: number): void;
}
