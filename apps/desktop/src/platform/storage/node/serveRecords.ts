import type { RecordRepo } from 'local-store';
import type { z } from 'zod';
import { DisposableStore, type IDisposable } from '../../../base/common/lifecycle';
import type { Feature } from '../../entitlement/common/features';
import type { IWindowChannel } from '../../ipc/common/channels';
import type { RecordContracts } from '../common/records';
import type { RecordStore } from './recordStore';

export interface RecordGuard<T> {
  idOf(record: T): string;
  /** 새로 쓸 때 따질 기능. 가르지 않으면 null */
  feature: Feature | null;
  /** 사람이 쓴 것. 이것이 그대로면 막지 않는다. 요금제가 내려가도 파일을 옮긴 것은 따라가야 한다 */
  written(record: T): unknown;
}

/** 기록의 계약 셋을 DB에 잇는다. 지우기는 요금제가 내려가도 된다 */
export function serveRecords<S extends z.ZodType, R extends RecordRepo<any>>(channel: IWindowChannel, contracts: RecordContracts<S>, store: RecordStore<z.output<S>, R>, guard: RecordGuard<z.output<S>>): IDisposable {
  const all = new DisposableStore();
  all.add(channel.handle(contracts.list, async () => ({ records: await store.list() }) as never));
  all.add(
    channel.handle(contracts.save, async (input, { requireFeature }) => {
      const { records } = input as { records: z.output<S>[] };
      const known = new Map((await store.getMany(records.map((record) => guard.idOf(record)))).map((record) => [guard.idOf(record), record]));
      const isSame = (record: z.output<S>) => {
        const before = known.get(guard.idOf(record));
        return before !== undefined && JSON.stringify(guard.written(before)) === JSON.stringify(guard.written(record));
      };
      if (guard.feature !== null && !records.every(isSame)) await requireFeature(guard.feature);
      await store.put(...records);
    }),
  );
  all.add(channel.handle(contracts.remove, (input) => store.remove({ ids: (input as { ids: string[] }).ids } as never)));
  return all;
}
