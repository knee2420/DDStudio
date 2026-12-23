import type { MessageChannelMain, utilityProcess } from 'electron';
import { PortMessageReader, PortMessageWriter } from 'vscode-jsonrpc/node';
import { PORT_HANDSHAKE } from '../core/protocol';
import type { ExitInfo, Launcher } from '../core/types';
import { killTree } from './killTree';
import { readOutput } from './output';
import { toNodePort } from './portShim';
import { createRpcLink } from './rpcLink';

export interface ElectronProcessOptions {
  /** main 프로세스의 electron 모듈에서 앱이 넘긴다. 이 패키지는 electron을 직접 가져오지 않는다 */
  electron: { utilityProcess: typeof utilityProcess; MessageChannelMain: typeof MessageChannelMain };
  modulePath: string;
  args?: string[];
  /** 작업 관리자에 보이는 이름 */
  serviceName?: string;
}

/** Electron utilityProcess로 띄우고 MessageChannelMain으로 이야기한다. app ready 뒤에 쓴다. */
export function electronProcess(options: ElectronProcessOptions): Launcher {
  return ({ onTrace }) => {
    const child = options.electron.utilityProcess.fork(options.modulePath, options.args, { serviceName: options.serviceName, stdio: ['ignore', 'pipe', 'pipe'] });
    const { port1, port2 } = new options.electron.MessageChannelMain();
    const port = toNodePort(port1);
    const rpc = createRpcLink(new PortMessageReader(port), new PortMessageWriter(port), onTrace);
    child.postMessage({ type: PORT_HANDSHAKE }, [port2]);
    port1.start();

    const output = readOutput(child.stdout, child.stderr);
    let exited: ExitInfo | undefined;
    const exitHandlers: ((exit: ExitInfo) => void)[] = [];
    child.once('exit', (code) =>
      output.drained(() => {
        exited = { code, signal: null };
        rpc.dispose();
        port1.close();
        for (const handler of exitHandlers) handler(exited);
      }),
    );

    return {
      ...rpc,
      get pid() {
        return child.pid;
      },
      onOutput: output.onOutput,
      onExit: (handler) => void (exited ? handler(exited) : exitHandlers.push(handler)),
      kill: () => {
        if (exited) return;
        // utilityProcess는 프로세스 그룹을 따로 만들지 않아 POSIX에서는 자신만 끝낼 수 있다
        if (process.platform === 'win32' && child.pid) killTree(child.pid, () => child.kill());
        else child.kill();
      },
    };
  };
}
