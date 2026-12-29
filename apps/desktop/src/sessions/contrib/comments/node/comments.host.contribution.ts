import { CommentThread } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ListThreads, RemoveThreads, SaveThreads } from '../common/comments';

class CommentsHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, entitlements: IEntitlementHostService) {
    super();
    const store = new RecordStore(database.records.comments, CommentThread, workspaces, (thread) => ({ id: thread.threadId, keys: { uri: thread.uri } }));
    this.register(channel.handle(ListThreads, async () => ({ threads: await store.list() })));
    this.register(
      channel.handle(SaveThreads, async ({ threads }) => {
        const known = new Map((await store.getMany(threads.map((thread) => thread.threadId))).map((thread) => [thread.threadId, thread]));
        for (const thread of threads) {
          const before = known.get(thread.threadId);
          // 있던 것을 마무리하거나 옮기는 일은 요금제가 내려가도 된다. 새로 쓰는 것만 막는다
          if (!before || writtenBy(thread) !== writtenBy(before)) entitlements.require('comments');
        }
        await store.put(...threads);
      }),
    );
    this.register(channel.handle(RemoveThreads, ({ threadIds }) => store.remove({ ids: threadIds })));
  }
}
const writtenBy = ({ comments }: CommentThread): string => JSON.stringify(comments.map(({ commentId, text }) => [commentId, text]));
hostContributions.register('comments', CommentsHost, [IWindowChannel, IDatabase, IWorkspaceHostService, IEntitlementHostService]);
