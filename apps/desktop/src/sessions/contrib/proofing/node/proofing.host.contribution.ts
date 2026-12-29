import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ProofRecords } from '../common/checks';

class ProofingHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, entitlements: IEntitlementHostService) {
    super();
    const store = new RecordStore(database.records.checks, ProofRecords.schema, workspaces, ({ runId, uri }) => ({ id: runId, keys: { uri } }));
    this.register(serveRecords(channel, ProofRecords, store, { idOf: ({ runId }) => runId, require: () => entitlements.require('ai.review'), written: ({ findings }) => findings }));
  }
}
hostContributions.register('proofing', ProofingHost, [IWindowChannel, IDatabase, IWorkspaceHostService, IEntitlementHostService]);
