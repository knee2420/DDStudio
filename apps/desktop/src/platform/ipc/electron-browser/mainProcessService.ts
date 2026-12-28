import { Emitter } from '../../../base/common/event';
import { getSandboxBridge } from '../../../base/parts/sandbox/electron-browser/globals';
import { ContractPeer, type IpcMessage, type IpcMeter, type WindowEnvelope } from '../common/ipc';

/** 화면 쪽 끝. 문은 하나지만 workbench 본체와 agent 본체를 따로 부른다. 재는 것은 workbench 본체에 부탁할 때만이다 */
export function connectToHosts(meter?: IpcMeter): Record<WindowEnvelope['peer'], ContractPeer> {
  const bridge = getSandboxBridge();
  const connect = (peer: WindowEnvelope['peer'], measured?: IpcMeter) => {
    const received = new Emitter<IpcMessage>();
    bridge.onMessage((envelope) => {
      const { peer: from, message } = envelope as WindowEnvelope;
      if (from === peer) received.fire(message);
    });
    return new ContractPeer({ send: (message) => bridge.send({ peer, message } satisfies WindowEnvelope), onMessage: received.event }, measured);
  };
  return { workbench: connect('workbench', meter), agent: connect('agent') };
}
