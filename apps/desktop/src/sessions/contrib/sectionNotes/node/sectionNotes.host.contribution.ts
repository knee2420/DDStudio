import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { NoteRecords } from '../common/noteRecords';

class SectionNotesHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, entitlements: IEntitlementHostService) {
    super();
    const store = new RecordStore(database.records.notes, NoteRecords.schema, workspaces, (note) => ({ id: note.noteId, keys: { uri: note.uri } }));
    this.register(serveRecords(channel, NoteRecords, store, { idOf: ({ noteId }) => noteId, require: () => entitlements.require('notes'), written: ({ text, refs, added, excluded, revisions }) => [text, refs, added, excluded, revisions] }));
  }
}
hostContributions.register('sectionNotes', SectionNotesHost, [IWindowChannel, IDatabase, IWorkspaceHostService, IEntitlementHostService]);
