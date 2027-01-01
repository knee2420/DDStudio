import type { Identity } from 'auth';
import type { Pipeline, Stage } from 'pipeline';
import type { Feature, Limit } from '../../entitlement/common/features';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 통로에 넣는 부탁 하나 */
export interface RequestAsk {
  /** 무슨 일인지. contract나 도구의 이름 */
  readonly name: string;
  /** 어디서 왔는지. 화면, 에이전트의 도구, 본체가 스스로 하는 일 */
  readonly from: 'window' | 'agent' | 'host';
  /** 요금제로 가르는 기능. 가르지 않는 일이면 null */
  readonly feature: Feature | null;
  /** 개수로 가르는 것 하나를 더할 때. used는 지금 있는 수 */
  readonly room?: { readonly limit: Limit; readonly used: number };
  /** 받은 값. 무엇에 하는 일인지 보고 정하는 단계가 쓴다 */
  readonly input?: unknown;
}
/** 단계가 받는 모양 */
export interface AppRequest extends RequestAsk {
  /** 지금 로그인한 사람. 팀과 역할도 여기에 있다 */
  readonly person: Identity | null;
}
export type RequestStage<C extends AppRequest = AppRequest> = Stage<C, unknown>;

/** 공통 단계의 이름. 새 단계의 자리는 이 이름의 앞뒤로 정한다 */
export const REQUEST_STAGES = { login: 'login', team: 'team', plan: 'plan' } as const;

export interface RequestLine<Extra = unknown> {
  /** 단계를 모두 지나면 work를 한다. 막히면 던지고 work는 하지 않는다 */
  run<T>(ask: RequestAsk & Extra, work: () => T | Promise<T>, options?: { signal?: AbortSignal; /** 잰 것을 이을 곳 */ origin?: unknown }): Promise<T>;
}

/**
 * 본체가 하는 모든 일이 지나는 통로. 로그인 → 팀 규칙 → 요금제를 지나야 실제 일을 한다.
 * 한도, 팀 거버넌스, 감사 기록처럼 일마다 가리지 않고 거는 것은 `use`로 단계를 더한다. 한 번 더하면 화면의 부탁과 에이전트의 도구에 함께 걸린다
 */
export const IRequestPipeline = createServiceIdentifier<IRequestPipeline>('requestPipeline');
export interface IRequestPipeline extends RequestLine {
  /** 모든 통로에 단계를 더한다. 이미 연 통로에도, 나중에 열 통로에도 걸린다 */
  use(stage: RequestStage): () => void;
  /** 공통 단계 뒤에 제 단계를 더한 통로. 제 단계도 빠뜨릴 수 없다 */
  open<Extra>(name: string, stages: readonly RequestStage<AppRequest & Extra>[]): RequestLine<Extra>;
  /** 실제로 도는 순서 */
  stages(): ReturnType<Pipeline<AppRequest>['stages']>;
  /** 지금 되는 기능인지 묻기만 한다. 보일지 고를 때 쓰고, 막는 데는 쓰지 않는다 */
  allows(feature: Feature): boolean;
}
