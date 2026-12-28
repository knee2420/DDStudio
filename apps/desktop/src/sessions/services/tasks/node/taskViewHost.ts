import { Disposable } from '../../../../base/common/lifecycle';
import { ITaskHostService } from '../../../../platform/agentTasks/common/agentTasks';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { GetRun } from '../common/tasks';

class TaskViewHost extends Disposable {
  constructor(channel: IWindowChannel, tasks: ITaskHostService) {
    super();
    this.register(
      channel.handle(GetRun, async ({ taskId }) => {
        const state = await tasks.get(taskId);
        if (!state) throw new AppError('not_found', '없는 일입니다');
        return { run: state.run };
      }),
    );
  }
}
hostContributions.register('taskView', TaskViewHost, [IWindowChannel, ITaskHostService]);
