import './evaluation.css';
import { registerAction } from '../../../../platform/actions/common/actions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerPanel } from '../../../../workbench/common/views';
import { registerToolView } from '../../../browser/chatExtensions';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { EVALUATION_PANEL, ShowEvaluation } from '../common/evaluation';
import { EvaluationCard } from './evaluationCard';
import { EvaluationHistory } from './evaluationHistory';
import { BeforeAfter, RoundList } from './roundViews';
import { registerRoundView } from './roundViewRegistry';

registerRoundView('list', RoundList);
registerRoundView('beforeAfter', BeforeAfter);
registerToolView('evaluation.save', EvaluationCard);
registerPanel({ type: EVALUATION_PANEL, title: '평가 기록', icon: 'agent', component: EvaluationHistory });
registerAction(ShowEvaluation, { title: '평가 기록 보기', palette: false }, async (accessor, { taskId }) => {
  const layout = accessor.get(ILayoutService);
  const { evaluation } = await accessor.get(ITaskViewService).load(taskId);
  if (!evaluation) throw new AppError('not_found', '평가하지 않은 일입니다');
  const open = layout.tabs.get().find((tab) => tab.type === EVALUATION_PANEL && tab.params['taskId'] === taskId);
  if (open) layout.activateTab(open.id);
  else await layout.openTab({ type: EVALUATION_PANEL, title: '평가 기록', params: { taskId }, beside: true });
});
