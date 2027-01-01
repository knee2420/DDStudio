import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { LibraryRecords } from '../common/library';

class LibraryHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService) {
    super();
    const store = new RecordStore(database.records.document_sources, LibraryRecords.schema, workspaces, (source) => ({ id: source.documentSourceId, keys: { uri: source.uri, source_id: source.sourceId } }));
    this.register(serveRecords(channel, LibraryRecords, store, { idOf: ({ documentSourceId }) => documentSourceId, feature: 'library', written: ({ kind, title, excerpt }) => [kind, title, excerpt] }));
  }
}
hostContributions.register('library', LibraryHost, [IWindowChannel, IDatabase, IWorkspaceHostService]);
