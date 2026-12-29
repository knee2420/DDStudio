import type { RecordFilter, RecordInput, RecordRepo } from 'local-store';
import type { z } from 'zod';
import { onUnexpectedError } from '../../../base/common/event';
import type { IWorkspaceHostService } from '../../workspaces/common/workspaces';

type TableOf<R> = R extends RecordRepo<infer T> ? T : never;
type KeysOf<R> = RecordInput<TableOf<R>>['keys'];
type Filter<R> = Omit<RecordFilter<TableOf<R>>, 'workspaceId'>;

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
    await this.repo.put(...values.map((body) => ({ ...this.describe(body), workspaceId, body })));
  }
  async get(id: string): Promise<T | null> {
    return this.parse(await this.repo.get(id));
  }
  async getMany(ids: readonly string[]): Promise<T[]> {
    return ids.length === 0 ? [] : this.parseAll(await this.repo.list({ ids }));
  }
  /** 넣은 순서 */
  async list(filter: Filter<R> = {}): Promise<T[]> {
    return this.parseAll(await this.repo.list({ ...filter, workspaceId: this.workspaces.require().id } as never));
  }
  async remove(filter: Filter<R>): Promise<void> {
    await this.repo.remove(filter as never);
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
