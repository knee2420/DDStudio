import { ReviewFile, type Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ListReviews, LoadReview, SaveReview } from '../common/review';

/** 승인 대기를 DB에 보관한다. 앱이 꺼져도 남는다 */
class ReviewStore extends Disposable {
  constructor(channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService) {
    super();
    const { reviews } = database.records;
    const idOf = (uri: Uri) => `${workspaces.require().id}:${uri}`;
    this.register(
      channel.handle(SaveReview, async ({ uri, review }) => {
        const id = idOf(uri);
        if (review) await reviews.put({ id, workspaceId: workspaces.require().id, keys: { uri }, body: review });
        else await reviews.remove({ ids: [id] });
      }),
    );
    this.register(channel.handle(LoadReview, async ({ uri }) => ({ review: read(await reviews.get(idOf(uri))) })));
    this.register(
      channel.handle(ListReviews, async () => ({
        reviews: (await reviews.list({ workspaceId: workspaces.require().id })).flatMap((body) => {
          const review = read(body);
          return review ? [{ uri: review.uri, count: review.hunks.filter((hunk) => hunk.status === 'waiting').length }] : [];
        }),
      })),
    );
  }
}
hostContributions.register('review', ReviewStore, [IWindowChannel, IDatabase, IWorkspaceHostService]);

/** 옛 버전이 남긴 모양이라 읽을 수 없으면 없는 것으로 친다 */
function read(body: unknown): ReviewFile | null {
  if (body === null) return null;
  const parsed = ReviewFile.safeParse(body);
  if (!parsed.success) onUnexpectedError(parsed.error);
  return parsed.success ? parsed.data : null;
}
