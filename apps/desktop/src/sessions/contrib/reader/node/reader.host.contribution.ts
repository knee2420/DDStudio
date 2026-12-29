import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { SummaryRecords } from '../common/reader';

class ReaderHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, entitlements: IEntitlementHostService) {
    super();
    const store = new RecordStore(database.records.summaries, SummaryRecords.schema, workspaces, ({ sourceId }) => ({ id: sourceId, keys: { source_id: sourceId } }));
    this.register(serveRecords(channel, SummaryRecords, store, { idOf: ({ sourceId }) => sourceId, require: () => entitlements.require('reader'), written: ({ sections }) => sections }));
  }
}
hostContributions.register('reader', ReaderHost, [IWindowChannel, IDatabase, IWorkspaceHostService, IEntitlementHostService]);
