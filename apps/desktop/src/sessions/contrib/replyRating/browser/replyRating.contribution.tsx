import { Button } from 'design-kit/core/inputs/button';
import { useObservable } from '../../../../base/browser/useObservable';
import { Disposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { WorkspaceRecords } from '../../../../workbench/services/records/browser/workspaceRecords';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { registerReplyFooter } from '../../../browser/chatExtensions';
import { IChatService } from '../../chat/common/chatService';
import { RatingRecords, type ReplyRating } from '../common/replyRating';

const IReplyRatings = createServiceIdentifier<ReplyRatings>('replyRatings');
/** 답의 좋아요와 아쉬움. 다시 누르면 지운다 */
class ReplyRatings extends Disposable {
  private readonly records: WorkspaceRecords<typeof RatingRecords.schema>;
  readonly all: IObservable<readonly ReplyRating[]>;
  constructor(channel: IContractChannel, workspaces: IWorkspaceService) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, RatingRecords, ({ messageId }) => messageId));
    this.all = this.records.all;
  }
  async rate(messageId: string, conversationId: string, value: ReplyRating['value']): Promise<void> {
    if (this.records.find(messageId)?.value === value) return this.records.remove(messageId);
    await this.records.save({ messageId, conversationId, value, updatedAt: Date.now() });
  }
}
registerSingleton(IReplyRatings, ReplyRatings, [IWorkbenchChannel, IWorkspaceService]);

const CHOICES = [['good', '좋은 답', 'thumbs-up'], ['bad', '아쉬운 답', 'thumbs-down']] as const;
function Rating({ messageId, isDone }: { messageId: string; isDone: boolean }) {
  const ratings = useService(IReplyRatings);
  const chat = useService(IChatService);
  const notifications = useService(INotificationService);
  const conversationId = useObservable(chat.current)?.conversationId;
  const value = useObservable(ratings.all).find((rating) => rating.messageId === messageId)?.value;
  if (!isDone || !conversationId) return null;
  return (
    <span className="app-reply-rating" role="group" aria-label="이 답 평가">
      {CHOICES.map(([key, label, icon]) => (
        <Button key={key} size="xs" variant={value === key ? 'subtle' : 'ghost'} aria-label={label} title={label} aria-pressed={value === key} onClick={() => void ratings.rate(messageId, conversationId, key).catch((error: unknown) => notifications.error(error))}><Icon name={icon} size={12} /></Button>
      ))}
    </span>
  );
}
registerReplyFooter({ id: 'rating', order: 1, component: Rating });
