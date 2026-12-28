import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ActivityRow, RowButton } from '../../../browser/activityRow';
import type { ToolViewProps } from '../../../browser/chatExtensions';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { ShowEvaluation } from '../common/evaluation';

/** 마지막 평가 줄은 카드로, 앞의 것은 한 줄로 */
export function EvaluationCard({ activity }: ToolViewProps) {
  const { activities, evaluation } = useObservable(useService(ITaskViewService).viewOf(activity.taskId));
  const commands = useService(ICommandService);
  const last = activities.findLast((each) => each.command === activity.command && each.status === 'done');
  const round = evaluation?.rounds.at(-1);
  if (!round || last?.callId !== activity.callId) return <ActivityRow activity={activity} />;
  const missed = new Set(round.gaps.flatMap((gap) => gap.criterionId ?? []));
  return (
    <section className="app-evaluation-card" aria-label="평가">
      <ActivityRow activity={activity} action={<RowButton onClick={() => commands.run(ShowEvaluation, { taskId: activity.taskId })}>기록 보기</RowButton>} />
      <ol aria-label="평가마다 된 기준">{evaluation!.rounds.map(({ number, passed, total }) => <li key={number}><span style={{ height: `${total === 0 ? 100 : (passed / total) * 100}%` }} title={`${number}번째 ${passed}/${total}`} /></li>)}</ol>
      <ul>{evaluation!.criteria.map(({ id, text, must }) => <li key={id} data-missed={missed.has(id) || undefined}>{missed.has(id) ? '✕' : '✓'} {text}{!must && <small> · 되면 좋음</small>}</li>)}</ul>
    </section>
  );
}
