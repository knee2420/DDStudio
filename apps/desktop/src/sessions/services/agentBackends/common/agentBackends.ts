import type { IObservable } from '../../../../base/common/observable';
import type { BackendId, BackendInfo, BackendsState } from '../../../../platform/agentBackends/common/agentBackends';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export const IAgentBackendsService = createServiceIdentifier<IAgentBackendsService>('agentBackendsService');
/** 화면이 보는 연결들. 고치는 것은 모두 본체가 한다 */
export interface IAgentBackendsService {
  /** 아직 받지 못했으면 null */
  readonly state: IObservable<BackendsState | null>;
  readonly selected: IObservable<BackendInfo | null>;
  /** 확인하고 있는 연결 */
  readonly checking: IObservable<ReadonlySet<BackendId>>;
  select(id: BackendId | null): Promise<void>;
  configure(id: BackendId, change: { fields?: Record<string, string>; model?: string | null; effort?: string | null }): Promise<void>;
  setSecret(id: BackendId, value: string | null): Promise<void>;
  check(id: BackendId): Promise<void>;
  signIn(id: BackendId, methodId: string): Promise<void>;
  signOut(id: BackendId): Promise<void>;
  /** 남은 양을 새로 읽게 한다. 결과는 `state`로 온다 */
  refreshQuota(id: BackendId): Promise<void>;
}
