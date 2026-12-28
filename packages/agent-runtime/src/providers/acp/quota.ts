import { z } from 'zod';

// `quota/status`는 아직 실험 중인 규약이다. SDK의 안정된 쪽에는 없어 모양을 여기서 직접 확인한다
const Meter = z.object({
  meterId: z.string(),
  label: z.string().nullish(),
  /** 0~100. 넘게 쓰면 100보다 클 수 있다 */
  usedPercent: z.number().nullish(),
  used: z.number().nullish(),
  limit: z.number().nullish(),
  remaining: z.number().nullish(),
  unit: z.string().nullish(),
  resetsAt: z.string().nullish(),
  status: z.string().nullish(),
});
const Pool = z.object({ poolId: z.string(), label: z.string().nullish(), description: z.string().nullish(), state: z.string().nullish(), meters: z.array(Meter) });
const Status = z.object({ pools: z.array(Pool) });

/** 알려 주지 않은 값은 비어 있다. 비어 있다고 무제한은 아니다 */
export type AcpQuotaMeter = z.infer<typeof Meter>;
export type AcpQuotaPool = z.infer<typeof Pool>;

interface Asker {
  request<Response>(method: string, params?: unknown): Promise<Response>;
}

/** 에이전트가 알려 준다고 한 때만 묻는다. 못 받아도 하던 일을 막지 않는다 */
export async function readQuota(agent: Asker, capabilities: unknown): Promise<AcpQuotaPool[] | null> {
  if (!(capabilities as { quota?: unknown } | null | undefined)?.quota) return null;
  try {
    return Status.parse(await agent.request<unknown>('quota/status', {})).pools;
  } catch {
    return null;
  }
}
