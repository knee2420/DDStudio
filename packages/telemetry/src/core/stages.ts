import type { Carrier, Measurement, Measures } from './measurement';

/** `pipeline`의 `AroundInfo`에서 쓰는 것만. 두 패키지는 서로를 모르고 모양으로 맞는다 */
export interface StageLike {
  pipeline: string;
  id: string;
  parentId: string | null;
  stage: string | null;
  attempt: number;
  origin: unknown;
}

export interface StageMeterOptions<I extends StageLike> {
  /** 단계마다 함께 남길 것 */
  attributes?: (info: I) => Readonly<Record<string, unknown>> | undefined;
}

export interface StageMeter<I extends StageLike> {
  /** pipeline의 `around`에 넣는다 */
  around: (info: I, next: () => Promise<{ stopped: string | null }>) => Promise<void>;
  /** 단계 안에서 더 잘게 잴 때 쓴다. id는 단계가 받은 `tools.id` */
  of(id: string): Measurement | undefined;
}

/**
 * pipeline의 모든 단계를 잰다. 실행 하나가 한 묶음이 되고 단계가 그 안에 놓인다.
 * `origin`에 다른 프로세스의 이음표나 재고 있는 것을 넘기면 그 안에 이어진다
 */
export function measureStages<I extends StageLike>(measures: Measures, options: StageMeterOptions<I> = {}): StageMeter<I> {
  const live = new Map<string, Measurement>();
  return {
    of: (id) => live.get(id),
    around: (info, next) => {
      const parent = info.parentId === null ? originOf(info.origin) : live.get(info.parentId);
      const name = info.stage === null ? info.pipeline : `${info.pipeline}.${info.stage}`;
      return measures.measure(name, { parent, attributes: { ...(info.attempt > 1 && { attempt: info.attempt }), ...options.attributes?.(info) } }, async (measurement) => {
        live.set(info.id, measurement);
        try {
          const { stopped } = await next();
          if (stopped !== null) measurement.set({ stopped: stopped || true });
        } finally {
          live.delete(info.id);
        }
      });
    },
  };
}

const originOf = (origin: unknown): Measurement | Carrier | undefined => (typeof origin === 'object' && origin !== null && ('traceparent' in origin || 'carrier' in origin) ? (origin as Measurement | Carrier) : undefined);
