import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import type { IContractChannel, InputOf, IpcMessage, NoticeContract } from './ipc';

/** 화면에서 workbench 본체를 부르는 곳 */
export const IWorkbenchChannel = createServiceIdentifier<IContractChannel>('workbenchChannel');
/** 화면에서 agent 본체를 부르는 곳 */
export const IAgentChannel = createServiceIdentifier<IContractChannel>('agentChannel');

/** workbench 본체에서 화면을 상대하는 곳. 창이 새로 열려도 맡은 일은 그대로다 */
export const IWindowChannel = createServiceIdentifier<IWindowChannel>('windowChannel');
export interface IWindowChannel extends Pick<IContractChannel, 'handle'> {
  /** 열린 창 모두에 알린다 */
  notify<C extends NoticeContract>(contract: C, input: InputOf<C>): void;
}

/** 화면과 agent 본체 사이. 내용은 보지 않고 넘기기만 한다 */
export const IAgentRelay = createServiceIdentifier<IAgentRelay>('agentRelay');
export interface IAgentRelay {
  /** 화면이 보낸 것 */
  readonly onMessage: Event<IpcMessage>;
  /** 열린 창 모두에게 */
  send(message: IpcMessage): void;
}
