import type { RecordRepo } from 'local-store';
import type { ITelemetryService } from '../../telemetry/common/telemetry';
import type { IDatabase } from '../common/storage';

/** 기록 표를 읽고 쓰는 일을 모두 잰다. 쓰는 쪽은 재는 줄 모른다. 재지 않으면 받은 것을 그대로 돌려준다 */
export function measureRecords(database: IDatabase, telemetry: ITelemetryService): IDatabase {
  if (!telemetry.enabled) return database;
  const measured = (table: string, repo: RecordRepo<any>): RecordRepo<any> => {
    const run = <T>(op: string, count: number | undefined, work: () => Promise<T>) => telemetry.measure(`storage.record.${op}`, { attributes: { table, count } }, work);
    return {
      put: (...records) => run('put', records.length, () => repo.put(...records)),
      get: (id) => run('get', undefined, () => repo.get(id)),
      list: (filter) => run('list', undefined, () => repo.list(filter)),
      remove: (filter) => run('remove', undefined, () => repo.remove(filter)),
    };
  };
  const { conversations, tasks, workspaces, pieces, records } = database;
  return { conversations, tasks, workspaces, pieces, records: Object.fromEntries(Object.entries(records).map(([table, repo]) => [table, measured(table, repo as RecordRepo<any>)])) as unknown as IDatabase['records'] };
}
