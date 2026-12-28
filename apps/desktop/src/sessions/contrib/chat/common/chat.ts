import type { Limits, TaskId } from 'contracts';
import { defineCommand } from '../../../../platform/commands/common/commands';
import type { NewContextItem } from '../../../services/contextSources/common/contextSources';
import type { SentExtra } from './chatService';

export const CHAT_VIEW = 'chat';

/** 비우면 고른 글, 고른 글이 없으면 지금 문서 */
export const AddContext = defineCommand<{ items: NewContextItem[] } | void>('composer.addContext');
/** 입력칸에 붙인 조각도 함께 간다. 일하는 중이면 줄을 서고, 그때는 아직 작업 번호가 없다 */
export const SendToAgent = defineCommand<{ prompt: string } & Partial<Pick<SentExtra, 'context' | 'claimId' | 'permission' | 'web' | 'limits'>>, { taskId: TaskId | null }>('agent.send');
/** 하던 일을 멈추지 않고 말을 더한다 */
export const AddMessageToAgent = defineCommand<{ text: string }>('agent.addMessage');
export const CancelTask = defineCommand('agent.cancel');
/** 멈추거나 끊긴 일을 같은 번호로 이어 한다. 저절로는 부르지 않는다 */
export const ResumeTask = defineCommand<{ taskId: TaskId; limits?: Limits | null }>('agent.resume');
export const ShowChat = defineCommand('chat.show');
export const NewChat = defineCommand('chat.new');
/** 판정 하나만 다시 보게 한다 */
export const RecheckClaim = defineCommand<{ claimId: string; text: string; uri: string | null }>('evidence.recheck');
