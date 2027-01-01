import { ipcMain, type WebContents } from 'electron';
import { Emitter } from '../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import type { IAgentRelay, IWindowChannel } from '../common/channels';
import { ContractPeer, IPC_CHANNEL, type HandlerContext, type IpcGate, type InputOf, type IpcMessage, type IpcMeter, type NoticeContract, type ParsedInputOf, type ReplyOf, type RequestContract, type WindowEnvelope } from '../common/ipc';

type Handler = (input: any, context: HandlerContext) => unknown;
type Listener = (input: any) => void;

/** workbench 본체 쪽 끝. 창마다 끝을 하나씩 두고, 맡은 일은 모든 창이 함께 쓴다 */
export class IpcMainService extends Disposable implements IWindowChannel {
  private readonly handlers = new Map<RequestContract, Handler>();
  private readonly listeners: (readonly [NoticeContract, Listener])[] = [];
  private readonly windows = new Map<number, { contents: WebContents; peer: ContractPeer; received: Emitter<IpcMessage> }>();
  private readonly agentMessage = this.register(new Emitter<IpcMessage>());
  readonly agentRelay: IAgentRelay = {
    onMessage: this.agentMessage.event,
    send: (message) => {
      for (const { contents } of this.windows.values()) this.post(contents, 'agent', message);
    },
  };

  constructor(
    private readonly gate: IpcGate,
    private readonly meter?: IpcMeter,
  ) {
    super();
    const receive = (event: Electron.IpcMainEvent, envelope: WindowEnvelope) => {
      const window = this.windows.get(event.sender.id);
      // 우리가 연 창의 맨 위 화면에서 온 것만 받는다. 문서에 끼워 넣은 웹 페이지는 부를 수 없다
      if (!window || event.senderFrame !== event.sender.mainFrame) return;
      if (envelope?.peer === 'agent') this.agentMessage.fire(envelope.message);
      else if (envelope?.peer === 'workbench') window.received.fire(envelope.message);
    };
    ipcMain.on(IPC_CHANNEL, receive);
    this.register(toDisposable(() => ipcMain.off(IPC_CHANNEL, receive)));
  }

  addWindow(contents: WebContents): IDisposable {
    const received = new Emitter<IpcMessage>();
    const peer = new ContractPeer({ send: (message) => this.post(contents, 'workbench', message), onMessage: received.event }, this.meter);
    for (const [contract, handler] of this.handlers) peer.handle(contract, handler as never);
    for (const [contract, listener] of this.listeners) peer.on(contract, listener);
    const { id } = contents;
    this.windows.set(id, { contents, peer, received });
    return toDisposable(() => {
      this.windows.delete(id);
      peer.dispose();
    });
  }

  handle<C extends RequestContract>(contract: C, handler: (input: ParsedInputOf<C>, context: HandlerContext) => ReplyOf<C> | void | Promise<ReplyOf<C> | void>): IDisposable {
    const { name, feature } = contract;
    // 창에서 온 부탁은 하나도 빠짐없이 통로를 지난다. 기능이 따로 막지 않는다
    const gated: Handler = (input, { signal }) =>
      this.gate.run(
        { name, feature: (typeof feature === 'function' ? feature(input) : feature) ?? null, input },
        () => handler(input, { signal, requireFeature: (needed) => this.gate.run({ name, feature: needed, input }, () => undefined, { signal }) }),
        { signal },
      );
    this.handlers.set(contract, gated);
    const added = [...this.windows.values()].map(({ peer }) => peer.handle(contract, gated as never));
    return toDisposable(() => {
      this.handlers.delete(contract);
      for (const item of added) item.dispose();
    });
  }

  /** 화면이 보낸 알림을 듣는다. 창을 열기 전에 부른다 */
  on<C extends NoticeContract>(contract: C, listener: (input: ParsedInputOf<C>) => void): void {
    this.listeners.push([contract, listener]);
  }

  notify<C extends NoticeContract>(contract: C, input: InputOf<C>): void {
    for (const { peer } of this.windows.values()) peer.notify(contract, input);
  }

  private post(contents: WebContents, peer: WindowEnvelope['peer'], message: IpcMessage): void {
    if (!contents.isDestroyed()) contents.send(IPC_CHANNEL, { peer, message } satisfies WindowEnvelope);
  }
}
