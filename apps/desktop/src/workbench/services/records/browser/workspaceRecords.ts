import type { Uri } from 'contracts';
import type { z } from 'zod';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { isInside, movedPath } from '../../../../base/common/path';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import type { RecordContracts } from '../../../../platform/storage/common/records';
import { getActiveTelemetry } from '../../../../platform/telemetry/common/telemetry';
import type { IFileService } from '../../files/common/fileService';
import type { IWorkspaceService } from '../../workspace/common/workspace';

/** 열린 작업 폴더의 기록을 모두 들고 있다. 저장이 되어야 화면에도 바뀐다 */
export class WorkspaceRecords<S extends z.ZodType, T extends z.output<S> = z.output<S>> extends Disposable {
  readonly all = new ObservableValue<readonly T[]>([]);
  private turn = 0;

  constructor(
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
    private readonly contracts: RecordContracts<S>,
    private readonly idOf: (record: T) => string,
  ) {
    super();
    this.register(workspaces.onDidOpen(() => void this.load()));
    if (workspaces.state.get().current) void this.load();
  }
  private async load(): Promise<void> {
    const mine = (this.turn += 1);
    this.all.set([]);
    const telemetry = getActiveTelemetry();
    const domain = this.contracts.list.name.split('.').slice(0, -1).join('.') || this.contracts.list.name;
    try {
      const { records } = (await (telemetry?.enabled
        ? telemetry.measure(`features.records.${domain}.load`, () => this.channel.call(this.contracts.list, {} as never))
        : this.channel.call(this.contracts.list, {} as never))) as { records: T[] };
      if (mine !== this.turn) return;
      // 받는 사이에 저장한 것이 있으면 그것이 새것이다
      const own = new Set(this.all.get().map(this.idOf));
      this.all.set([...records.filter((record) => !own.has(this.idOf(record))), ...this.all.get()]);
      telemetry?.observe('features.records.loaded_count', records.length, 'count', { domain });
    } catch (error) {
      onUnexpectedError(error);
    }
  }

  find(id: string): T | undefined {
    return this.all.get().find((record) => this.idOf(record) === id);
  }
  /** 문서에 딸린 기록이면, 파일을 옮길 때 함께 옮긴다 */
  followFiles(files: IFileService, uriOf: (record: T) => Uri, withUri: (record: T, uri: Uri) => T): this {
    this.register(
      files.onDidMove(({ from, to }) => {
        const moved = this.all.get().filter((record) => isInside(uriOf(record), from)).map((record) => withUri(record, movedPath(uriOf(record), from, to)));
        void this.save(...moved).catch(onUnexpectedError);
      }),
    );
    return this;
  }
  async save(...records: readonly T[]): Promise<void> {
    if (records.length === 0) return;
    const mine = this.turn;
    await this.channel.call(this.contracts.save, { records: [...records] } as never);
    if (mine === this.turn) this.merge(records);
  }
  /** 본체가 이미 저장한 것을 화면에도 넣는다 */
  merge(records: readonly T[]): void {
    const changed = new Map(records.map((record) => [this.idOf(record), record]));
    const kept = this.all.get().map((record) => {
      const next = changed.get(this.idOf(record));
      changed.delete(this.idOf(record));
      return next ?? record;
    });
    this.all.set([...kept, ...changed.values()]);
  }
  async remove(...ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.channel.call(this.contracts.remove, { ids: [...ids] } as never);
    this.all.set(this.all.get().filter((record) => !ids.includes(this.idOf(record))));
  }
}
