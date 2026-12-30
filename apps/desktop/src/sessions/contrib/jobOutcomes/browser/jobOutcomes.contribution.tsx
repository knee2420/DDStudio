import './jobOutcomes.css';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { registerReplyFooter } from '../../../browser/chatExtensions';
import { IJobOutcomes } from '../../../services/jobOutcomes/common/jobOutcomes';
import { IChatService } from '../../chat/common/chatService';

/** 이 답이 고친 것을 사람이 어떻게 했는지 */
function Outcome({ messageId }: { messageId: string }) {
  const outcomes = useService(IJobOutcomes);
  const jobId = useService(IChatService).taskOf(messageId);
  const outcome = useObservable(outcomes.all).find((each) => each.jobId === jobId);
  const waiting = useObservable(outcomes.pending).filter((each) => each.jobId === jobId).reduce((all, { hunkIds }) => all + hunkIds.length, 0);
  const sum = (key: 'kept' | 'reverted') => outcome?.reviews.reduce((all, review) => all + review[key], 0) ?? 0;
  const parts = [
    outcome?.direct && (outcome.direct.isApplied ? '문서에 바로 넣음' : '넣었다가 되돌림'),
    sum('kept') > 0 && `승인 ${sum('kept')}`,
    sum('reverted') > 0 && `되돌림 ${sum('reverted')}`,
    waiting > 0 && `승인 대기 ${waiting}`,
  ].filter(Boolean);
  return parts.length === 0 ? null : <small className="app-reply-outcome">{parts.join(' · ')}</small>;
}
registerReplyFooter({ id: 'outcome', order: 0, component: Outcome });
