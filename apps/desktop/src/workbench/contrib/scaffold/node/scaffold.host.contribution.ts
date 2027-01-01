import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { MirrorRecords } from '../common/scaffold';

class ScaffoldHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService) {
    super();
    const store = new RecordStore(database.records.mirrors, MirrorRecords.schema, workspaces, (mirror) => ({ id: mirror.mirrorId, keys: { outline_uri: mirror.outlineUri, document_uri: mirror.documentUri } }));
    this.register(serveRecords(channel, MirrorRecords, store, { idOf: ({ mirrorId }) => mirrorId, feature: 'scaffold', written: ({ text }) => text }));
  }
}
hostContributions.register('scaffold', ScaffoldHost, [IWindowChannel, IDatabase, IWorkspaceHostService]);
