import type { RecordRepo } from 'local-store';
import type { z } from 'zod';
import { DisposableStore, type IDisposable } from '../../../base/common/lifecycle';
import type { IWindowChannel } from '../../ipc/common/channels';
import type { RecordContracts } from '../common/records';
import { getStorageTelemetry, type RecordStore } from './recordStore';

export interface RecordGuard<T> {
  idOf(record: T): string;
  /** 요금제가 막는 일이면 던진다 */
  require(): void;
  /** 사람이 쓴 것. 이것이 그대로면 막지 않는다. 요금제가 내려가도 파일을 옮긴 것은 따라가야 한다 */
  written(record: T): unknown;
}

/** 기록의 계약 셋을 DB에 잇는다. 지우기는 요금제가 내려가도 된다 */
export function serveRecords<S extends z.ZodType, R extends RecordRepo<any>>(channel: IWindowChannel, contracts: RecordContracts<S>, store: RecordStore<z.output<S>, R>, guard: RecordGuard<z.output<S>>): IDisposable {
  const all = new DisposableStore();
  const domain = contracts.list.name.split('.').slice(0, -1).join('.') || contracts.list.name;
  const run = <T>(op: string, work: () => Promise<T>): Promise<T> => {
    const telemetry = getStorageTelemetry();
    return telemetry?.enabled ? telemetry.measure(`storage.serve.${domain}.${op}`, work) : work();
  };
  all.add(channel.handle(contracts.list, () => run('list', async () => ({ records: await store.list() }) as never)));
  all.add(
    channel.handle(contracts.save, (input) =>
      run('save', async () => {
        const { records } = input as { records: z.output<S>[] };
        const known = new Map((await store.getMany(records.map((record) => guard.idOf(record)))).map((record) => [guard.idOf(record), record]));
        const isSame = (record: z.output<S>) => {
          const before = known.get(guard.idOf(record));
          return before !== undefined && JSON.stringify(guard.written(before)) === JSON.stringify(guard.written(record));
        };
        if (!records.every(isSame)) guard.require();
        await store.put(...records);
      }),
    ),
  );
  all.add(channel.handle(contracts.remove, (input) => run('remove', () => store.remove({ ids: (input as { ids: string[] }).ids } as never))));
  return all;
}
