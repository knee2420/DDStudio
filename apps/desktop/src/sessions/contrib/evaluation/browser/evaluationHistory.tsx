import { useEffect } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { onUnexpectedError } from '../../../../base/common/event';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { getRoundView } from './roundViewRegistry';

/** 평가 기록 탭. 앱을 다시 켜도 열려 있으므로 스스로 불러온다 */
export function EvaluationHistory({ params }: { params: Readonly<Record<string, unknown>> }) {
  const tasks = useService(ITaskViewService);
  const taskId = String(params['taskId']);
  const { evaluation } = useObservable(tasks.viewOf(taskId));
  useEffect(() => void tasks.load(taskId).catch(onUnexpectedError), [tasks, taskId]);
  if (!evaluation) return <p className="app-empty">평가 기록이 없습니다</p>;
  const View = getRoundView(evaluation.show);
  return (
    <div className="app-evaluation">
      <h2>기준 {evaluation.criteria.length}</h2>
      <ul>{evaluation.criteria.map(({ id, text, must }) => <li key={id}>{text}{must && <small> · 꼭</small>}</li>)}</ul>
      <View evaluation={evaluation} />
    </div>
  );
}
