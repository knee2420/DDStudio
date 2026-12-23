import { execa } from 'execa';
import { access, constants } from 'node:fs/promises';
import { delimiter, extname, isAbsolute, join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { ProcessHostError } from '../core/errors';
import { createOutputTail } from '../core/outputTail';
import type { OutputLine } from '../core/types';
import { killTree } from './killTree';
import { readOutput } from './output';

export interface CommandOptions {
  args?: string[];
  cwd?: string;
  /** 지금 환경 변수에 더할 값 */
  env?: Record<string, string>;
  /** 넘으면 딸린 프로그램까지 끝낸다. 없으면 끝날 때까지 기다린다 */
  timeoutMs?: number;
  signal?: AbortSignal;
  onOutput?: (line: OutputLine) => void;
}
export interface CommandResult {
  exitCode: number | null;
  signal: string | null;
  /** 마지막 200줄 */
  output: readonly OutputLine[];
}
export interface CommandProcess {
  pid: number;
  /** ACP처럼 표준 입출력으로 대화하는 프로그램에 쓴다 */
  stdin: Writable;
  stdout: Readable;
  /** 0이 아닌 종료 코드도 결과로 준다. 취소와 시간 초과는 ProcessHostError로 실패한다 */
  result: Promise<CommandResult>;
  /** 딸린 프로그램까지 끝낸다 */
  kill: () => void;
}

/** 설치된 프로그램의 경로를 찾는다. 없으면 null */
export async function findCommand(name: string, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const windows = process.platform === 'win32';
  const path = Object.entries(env).find(([key]) => key.toUpperCase() === 'PATH')?.[1] ?? '';
  const extensions = !windows || extname(name) ? [''] : (env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD').split(';');
  const folders = isAbsolute(name) ? [''] : path.split(delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const extension of extensions) {
      const file = join(folder, name + extension);
      if (await access(file, windows ? constants.F_OK : constants.X_OK).then(() => true, () => false)) return file;
    }
  }
  return null;
}

/**
 * claude, python, npm 같은 외부 프로그램을 실행한다. 셸을 거치지 않으므로 인자에 든 특수 문자가 명령이 되지 않는다.
 * 격리하지는 않는다. 실행한 프로그램은 사용자와 같은 권한으로 돈다.
 */
export async function runCommand(command: string, options: CommandOptions = {}): Promise<CommandProcess> {
  const { args = [], cwd, env, timeoutMs, signal, onOutput } = options;
  const cancelled = () => new ProcessHostError('cancelled', `${command} 실행을 취소했습니다`);
  if (signal?.aborted) throw cancelled();
  // Windows는 없는 프로그램도 종료 코드 1로만 알려 주므로 먼저 찾는다
  const file = await findCommand(command, { ...process.env, ...env });
  if (!file) throw new ProcessHostError('not_found', `${command}: 이 컴퓨터에서 찾을 수 없습니다`);

  const child = execa(file, args, {
    cwd,
    env,
    reject: false,
    buffer: false,
    stdin: 'pipe',
    windowsHide: true,
    // killTree가 POSIX에서 묶음째 끝내려면 자기 그룹이 있어야 한다
    detached: process.platform !== 'win32',
    cleanup: true,
  });
  if (!child.pid) {
    const failed = await child;
    throw new ProcessHostError('start_failed', failed.shortMessage ?? `${command}을 시작하지 못했습니다`);
  }
  const pid = child.pid;
  // 프로그램이 먼저 끝난 뒤에 쓴 입력은 버린다
  child.stdin.on('error', () => undefined);

  const tail = createOutputTail(onOutput);
  const output = readOutput(child.stdout, child.stderr);
  output.onOutput((source, text) => tail.push(source, text));

  let stopped: ProcessHostError | undefined;
  const kill = () => killTree(pid, () => child.kill('SIGKILL'));
  const stop = (error: ProcessHostError) => {
    stopped ??= error;
    kill();
  };
  const onAbort = () => stop(cancelled());
  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) onAbort();
  const timer = timeoutMs === undefined ? undefined : setTimeout(() => stop(new ProcessHostError('timeout', `${command}이 ${timeoutMs}ms 안에 끝나지 않았습니다`)), timeoutMs);

  const result = (async (): Promise<CommandResult> => {
    const done = await child;
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    await new Promise<void>((resolve) => output.drained(resolve));
    tail.flush();
    if (stopped) throw new ProcessHostError(stopped.code, stopped.message, { forced: true, output: tail.text() });
    return { exitCode: done.exitCode ?? null, signal: done.signal ?? null, output: tail.lines() };
  })();
  // 결과를 기다리지 않는 쪽 때문에 앱이 죽지 않게 한다. 기다리는 쪽에는 그대로 전달된다
  result.catch(() => undefined);
  return { pid, stdin: child.stdin, stdout: child.stdout, result, kill };
}
