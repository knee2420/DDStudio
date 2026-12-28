import './analysis.css';
import { registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerPanel } from '../../../../workbench/common/views';
import { ActivityRow, RowButton } from '../../../browser/activityRow';
import { registerToolView, type ToolViewProps } from '../../../browser/chatExtensions';
import { ANALYSIS_PANEL, ShowAnalysis } from '../common/analysis';
import { AnalysisBoard } from './analysisBoard';

function CreateSetRow({ activity }: ToolViewProps) {
  const commands = useService(ICommandService);
  return <ActivityRow activity={activity} action={activity.status === 'done' && <RowButton onClick={() => commands.run(ShowAnalysis, { taskId: activity.taskId })}>한눈에 보기</RowButton>} />;
}
registerToolView('marks.createSet', CreateSetRow);
registerPanel({ type: ANALYSIS_PANEL, title: '자료 한눈에', icon: 'inspect', component: AnalysisBoard });
registerAction(ShowAnalysis, { title: '자료 한눈에 보기', palette: false }, async (accessor, { taskId }) => {
  const layout = accessor.get(ILayoutService);
  const open = layout.tabs.get().find((tab) => tab.type === ANALYSIS_PANEL && tab.params['taskId'] === taskId);
  if (open) layout.activateTab(open.id);
  else await layout.openTab({ type: ANALYSIS_PANEL, title: '자료 한눈에', params: { taskId }, beside: true });
});
