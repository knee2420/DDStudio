import type { TaskId } from 'contracts';
import { defineCommand } from '../../../../platform/commands/common/commands';

export const WEB_WATCH_PANEL = 'webWatch';
/** 에이전트가 숨은 창에서 보는 페이지를 옆 칸에서 지켜본다. 보기만 한다 */
export const WatchWeb = defineCommand<{ taskId: TaskId }>('agent.watchWeb');
