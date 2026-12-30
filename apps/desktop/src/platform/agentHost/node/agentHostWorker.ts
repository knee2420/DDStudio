import { serveProcess } from 'process-host/worker';
import { Emitter, setUnexpectedErrorHandler } from '../../../base/common/event';
import { ContractPeer, type IpcMessage } from '../../ipc/common/ipc';
import { createErrorReporter } from '../../log/common/windowErrors';
import { getAgentProvider } from '../common/agentProvider';
import { AgentHost } from './agentHost';

/** 본체와 오가는 봉투. peer는 agent 본체가 상대하는 쪽이다 */
export interface AgentEnvelope {
  peer: 'window' | 'workbench';
  message: IpcMessage;
}
export const AGENT_MESSAGE = 'agent/message';
/** agent 본체에서 받는 곳이 없던 실패. 본체의 로그에 적는다 */
export const AGENT_ERROR = 'agent/error';

/** agent 본체를 켠다. 에이전트가 멈추거나 죽어도 앱은 그대로다 */
export function startAgentHost(): void {
  const received = { window: new Emitter<IpcMessage>(), workbench: new Emitter<IpcMessage>() };
  let host: AgentHost | undefined;
  serveProcess({
    connect: (_: unknown, { notify }) => {
      const connect = (peer: AgentEnvelope['peer']) => new ContractPeer({ send: (message) => notify(AGENT_MESSAGE, { peer, message } satisfies AgentEnvelope), onMessage: received[peer].event });
      setUnexpectedErrorHandler(createErrorReporter((error) => notify(AGENT_ERROR, error)));
      host ??= new AgentHost(connect('window'), connect('workbench'), getAgentProvider);
    },
    [AGENT_MESSAGE]: ({ peer, message }: AgentEnvelope) => received[peer].fire(message),
  });
}
