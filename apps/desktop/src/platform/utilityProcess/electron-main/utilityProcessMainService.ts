import { MessageChannelMain, utilityProcess } from 'electron';
import { join } from 'node:path';
import type { Launcher } from 'process-host';
import { electronProcess } from 'process-host/electron';
import type { IUtilityProcess, WorkerName } from '../node/utilityProcess';

export class UtilityProcessMainService implements IUtilityProcess {
  constructor(private readonly folder: string) {}
  launcher(worker: WorkerName): Launcher {
    return electronProcess({ electron: { utilityProcess, MessageChannelMain }, modulePath: join(this.folder, `${worker}.js`), serviceName: `DDStudio ${worker}` });
  }
}
