import { CommentThread } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ListThreads, RemoveThreads, SaveThreads } from '../common/comments';

class CommentsHost extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService) {
    super();
    const store = new RecordStore(database.records.comments, CommentThread, workspaces, (thread) => ({ id: thread.threadId, keys: { uri: thread.uri } }));
    this.register(channel.handle(ListThreads, async () => ({ threads: await store.list() })));
    this.register(
      channel.handle(SaveThreads, async ({ threads }, { requireFeature }) => {
        const known = new Map((await store.getMany(threads.map((thread) => thread.threadId))).map((thread) => [thread.threadId, thread]));
        // 있던 것을 마무리하거나 옮기는 일은 요금제가 내려가도 된다. 새로 쓰는 것만 막는다
        const isWriting = threads.some((thread) => {
          const before = known.get(thread.threadId);
          return !before || writtenBy(thread) !== writtenBy(before);
        });
        if (isWriting) await requireFeature('comments');
        await store.put(...threads);
      }),
    );
    this.register(channel.handle(RemoveThreads, ({ threadIds }) => store.remove({ ids: threadIds })));
  }
}
const writtenBy = ({ comments }: CommentThread): string => JSON.stringify(comments.map(({ commentId, text }) => [commentId, text]));
hostContributions.register('comments', CommentsHost, [IWindowChannel, IDatabase, IWorkspaceHostService]);
