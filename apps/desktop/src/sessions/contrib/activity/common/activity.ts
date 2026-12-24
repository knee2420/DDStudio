import type { ControlJob } from '../../../../platform/jobs/common/jobs';
import type { InputOf, OutputOf } from '../../../../platform/ipc/common/ipc';
import { defineCommand } from '../../../../platform/commands/common/commands';

/** 뒤에서 도는 일을 건너뛰거나, 먼저 하거나, 멈춘다 */
export const ControlBackgroundJob = defineCommand<InputOf<typeof ControlJob>, OutputOf<typeof ControlJob>>('job.control');
/** 켜면 에이전트가 보는 곳으로 화면이 따라간다. 사람이 움직이면 저절로 꺼진다 */
export const ToggleFollow = defineCommand<void, { on: boolean }>('view.toggleFollow');
/** 일의 종류를 사람의 말로 */
export const jobLabel = (kind: string): string => ({ 'source.inspect': '자료 뜯어보기' })[kind] ?? kind;
