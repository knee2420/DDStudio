import { spawn } from 'node:child_process';
import { IPCMessageReader, IPCMessageWriter } from 'vscode-jsonrpc/node';
import type { ExitInfo, Launcher } from '../core/types';
import { killTree } from './killTree';
import { createRpcLink } from './rpcLink';

export interface NodeProcessOptions {
  /** process-host/worker의 serveProcess를 부르는 파일 */
  modulePath: string;
  args?: string[];
  execArgv?: string[];
  env?: Record<string, string>;
  cwd?: string;
  onStderr?: (text: string) => void;
}

/** Node 하위 프로세스로 띄운다. Electron main에서는 electron.ts의 utilityProcess를 쓴다. */
export function nodeProcess(options: NodeProcessOptions): Launcher {
  return ({ onTrace }) => {
    const child = spawn(process.execPath, [...(options.execArgv ?? []), options.modulePath, ...(options.args ?? [])], {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => options.onStderr?.(text));
    const rpc = createRpcLink(new IPCMessageReader(child), new IPCMessageWriter(child), onTrace);

    let exited: ExitInfo | undefined;
    const exitHandlers: ((exit: ExitInfo) => void)[] = [];
    const onExit = (exit: ExitInfo) => {
      if (exited) return;
      exited = exit;
      rpc.dispose();
      for (const handler of exitHandlers) handler(exit);
    };
    child.once('exit', (code, signal) => onExit({ code, signal }));
    child.once('error', () => onExit({ code: null, signal: null }));

    return {
      ...rpc,
      pid: child.pid,
      onExit: (handler) => void (exited ? handler(exited) : exitHandlers.push(handler)),
      kill: () => {
        if (!exited && child.pid) killTree(child.pid, () => child.kill('SIGKILL'));
      },
    };
  };
}
