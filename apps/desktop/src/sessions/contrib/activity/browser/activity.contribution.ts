import './activity.css';
import { registerAction } from '../../../../platform/actions/common/actions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { ControlJob } from '../../../../platform/jobs/common/jobs';
import { registerChatTray } from '../../../browser/chatExtensions';
import { ControlBackgroundJob, ToggleFollow } from '../common/activity';
import { ActivityBoard } from './activityBoard';
import { IFollowService } from './followService';
import './jobTracker';

registerChatTray({ id: 'activity', order: 5, component: ActivityBoard });
registerAction(ControlBackgroundJob, { title: '맡긴 일 다루기', palette: false }, (accessor, input) => accessor.get(IWorkbenchChannel).call(ControlJob, input));
registerAction(ToggleFollow, { title: '에이전트 따라가기 켜고 끄기', icon: 'eye', when: 'workspaceOpen' }, (accessor) => ({ on: accessor.get(IFollowService).toggle() }));
