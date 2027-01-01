import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ScreenMarkJob, ScreenMarkRecords } from '../common/screenMarks';
import { IScreenMarkHost } from './screenMarkHost';

class ScreenMarksStart extends Disposable {
  constructor(
    _marks: IScreenMarkHost,
    channel: IWindowChannel,
    database: IDatabase,
    workspaces: IWorkspaceHostService,
  ) {
    super();
    const store = new RecordStore(database.records.screen_marks, ScreenMarkJob, workspaces, ({ jobId }) => ({ id: jobId, keys: {} }));
    this.register(serveRecords(channel, ScreenMarkRecords, store, { idOf: ({ jobId }) => jobId, feature: null, written: (record) => record }));
  }
}
hostContributions.register('screenMarks', ScreenMarksStart, [IScreenMarkHost, IWindowChannel, IDatabase, IWorkspaceHostService]);
