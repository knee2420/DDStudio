import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { RatingRecords } from '../common/replyRating';

class ReplyRatingHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, entitlements: IEntitlementHostService) {
    super();
    const store = new RecordStore(database.records.ratings, RatingRecords.schema, workspaces, ({ messageId, conversationId }) => ({ id: messageId, keys: { conversation_id: conversationId } }));
    this.register(serveRecords(channel, RatingRecords, store, { idOf: ({ messageId }) => messageId, require: () => entitlements.require('ai.composer'), written: ({ value }) => value }));
  }
}
hostContributions.register('replyRating', ReplyRatingHost, [IWindowChannel, IDatabase, IWorkspaceHostService, IEntitlementHostService]);
