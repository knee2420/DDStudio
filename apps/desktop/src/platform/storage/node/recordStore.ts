import type { RecordFilter, RecordInput, RecordRepo } from 'local-store';
import type { z } from 'zod';
import { onUnexpectedError } from '../../../base/common/event';
import type { ITelemetryService } from '../../telemetry/common/telemetry';
import type { IWorkspaceHostService } from '../../workspaces/common/workspaces';

type TableOf<R> = R extends RecordRepo<infer T> ? T : never;
type KeysOf<R> = RecordInput<TableOf<R>>['keys'];
type Filter<R> = Omit<RecordFilter<TableOf<R>>, 'workspaceId'>;

let storageTelemetry: ITelemetryService | null = null;
/** 본체가 telemetry를 켠 뒤 한 번 연결한다. 모든 RecordStore·serveRecords가 공유한다 */
export function setStorageTelemetry(telemetry: ITelemetryService | null): void {
  storageTelemetry = telemetry;
}
export function getStorageTelemetry(): ITelemetryService | null {
  return storageTelemetry;
}

const SLOW_QUERY_MS = 16;

async function meterStorage<T>(op: string, count: number | undefined, work: () => Promise<T>): Promise<T> {
  const telemetry = storageTelemetry;
  if (!telemetry?.enabled) return work();
  const startedAt = performance.now();
  try {
    return await telemetry.measure(`storage.record.${op}`, { attributes: count !== undefined ? { count } : {} }, work);
  } finally {
    const ms = performance.now() - startedAt;
    telemetry.observe('storage.query_ms', ms, 'ms', { op });
    if (ms >= SLOW_QUERY_MS) telemetry.metric('storage.slow_query_ms', Number(ms.toFixed(2)), 'ms', { op, ...(count !== undefined && { count }) });
  }
}

/** 기록 표 하나를 정해진 모양으로 읽고 쓴다. 열린 작업 폴더의 것만 다룬다 */
export class RecordStore<T, R extends RecordRepo<any>> {
  constructor(
    private readonly repo: R,
    private readonly schema: z.ZodType<T>,
    private readonly workspaces: Pick<IWorkspaceHostService, 'require'>,
    private readonly describe: (value: T) => { id: string; keys: KeysOf<R> },
  ) {}

  /** 여럿이면 모두 되거나 모두 안 된다 */
  async put(...values: readonly T[]): Promise<void> {
    if (values.length === 0) return;
    const workspaceId = this.workspaces.require().id;
    await meterStorage('put', values.length, () => this.repo.put(...values.map((body) => ({ ...this.describe(body), workspaceId, body }))));
  }
  async get(id: string): Promise<T | null> {
    return this.parse(await meterStorage('get', 1, () => this.repo.get(id)));
  }
  async getMany(ids: readonly string[]): Promise<T[]> {
    return ids.length === 0 ? [] : this.parseAll(await meterStorage('getMany', ids.length, () => this.repo.list({ ids })));
  }
  /** 넣은 순서 */
  async list(filter: Filter<R> = {}): Promise<T[]> {
    const rows = await meterStorage('list', undefined, () => this.repo.list({ ...filter, workspaceId: this.workspaces.require().id } as never));
    return this.parseAll(rows);
  }
  async remove(filter: Filter<R>): Promise<void> {
    await meterStorage('remove', undefined, () => this.repo.remove(filter as never));
  }

  private parseAll(bodies: readonly unknown[]): T[] {
    return bodies.flatMap((body) => this.parse(body) ?? []);
  }
  /** 옛 버전이 남긴 모양이라 읽을 수 없으면 없는 것으로 친다. 하나 때문에 전체를 못 열게 하지 않는다 */
  private parse(body: unknown): T | null {
    if (body === null || body === undefined) return null;
    const parsed = this.schema.safeParse(body);
    if (!parsed.success) onUnexpectedError(parsed.error);
    return parsed.success ? parsed.data : null;
  }
}
