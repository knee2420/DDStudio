import './backgroundTasks.css';
import { mapObservable } from '../../../../base/common/observable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerPanel, registerView } from '../../../../workbench/common/views';
import { IBackgroundTasksService, OpenBackgroundTask, ShowBackgroundTasks, TASK_PANEL, TASKS_VIEW, toRows } from '../common/backgroundTasks';
import './backgroundTasksService';
import { TasksView } from './tasksView';
import { TaskTab } from './taskTab';

registerView({
  id: TASKS_VIEW,
  title: '작업',
  icon: 'review',
  location: 'left',
  order: 5,
  component: TasksView,
  // 도는 것과 확인이 필요한 것
  count: (accessor) => mapObservable(accessor.get(IBackgroundTasksService).jobs, (jobs) => toRows(jobs ?? []).filter(({ group }) => group !== 'finished').length),
});
registerPanel({ type: TASK_PANEL, title: '작업', component: TaskTab });
registerAction(ShowBackgroundTasks, { title: '작업 목록', icon: 'review', when: 'workspaceOpen', menus: [{ id: MenuId.AppView, group: '2_views', order: 5 }] }, (accessor) => accessor.get(ILayoutService).showView(TASKS_VIEW));
registerAction(OpenBackgroundTask, { title: '작업 자세히', palette: false }, async (accessor, { jobId }) => {
  const layout = accessor.get(ILayoutService);
  const title = accessor.get(IBackgroundTasksService).jobs.get()?.find(({ id }) => id === jobId)?.title ?? '작업';
  const open = layout.tabs.get().find(({ type, params }) => type === TASK_PANEL && params['jobId'] === jobId);
  if (open) layout.activateTab(open.id);
  else await layout.openTab({ type: TASK_PANEL, title, params: { jobId } });
});
