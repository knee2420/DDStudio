import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProcessPool, ProcessHostError, type ProcessPool } from 'process-host';
import { nodeProcess, runCommand } from 'process-host/node';
import { TaskError, type Place } from '../../src/index';

/** process-host의 풀을 일하는 곳으로 잇는다. 앱에서도 이 모양으로 잇는다 */
export const poolPlace = (pool: ProcessPool): Place => ({
  isolated: false,
  async call({ method, params, signal, onProgress }) {
    try {
      return await pool.run(method, params, { signal, onProgress, timeoutMs: false });
    } catch (error) {
      if (!(error instanceof ProcessHostError)) throw error;
      const last = error.output.split('\n').at(-1);
      throw new TaskError(error.code, last ? `${error.message} (${last})` : error.message, { cause: error });
    }
  },
});

export const openPool = (size: number) =>
  createProcessPool({ launch: nodeProcess({ modulePath: join(import.meta.dirname, 'worker.ts') }), size, cancelGraceMs: 300, restart: { baseDelayMs: 50 } });

export interface CodeResult {
  exitCode: number | null;
  output: string;
  truncated: boolean;
}

/**
 * 계약을 시험하려고 Node의 권한 모드로 흉내 낸 격리. 파일과 하위 프로세스, 환경 변수만 막는다.
 * 네트워크를 막지 못하고 악의적인 코드도 막는다고 보장하지 않으므로 앱에서는 쓰지 않는다.
 */
export const testSandbox: Place = {
  isolated: true,
  async call({ params, signal, rules }) {
    if (!rules) throw new Error('무엇을 풀어 줄지 받지 못했습니다');
    if (rules.network.length > 0) throw new TaskError('unsupported_rule', '이 흉내는 네트워크를 다루지 못합니다');
    const dir = await mkdtemp(join(tmpdir(), 'background-tasks-code-'));
    try {
      const file = join(dir, 'main.mjs');
      await writeFile(file, (params as { code: string }).code);
      const allow = [file, ...rules.read].map((path) => `--allow-fs-read=${path}`).concat(rules.write.map((path) => `--allow-fs-write=${path}`));
      const needed = ['PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'HOME', ...rules.env];
      const hidden = Object.keys(process.env).filter((key) => !needed.includes(key.toUpperCase()));
      let output = '';
      let size = 0;
      const running = await runCommand(process.execPath, {
        args: ['--permission', ...allow, `--max-old-space-size=${rules.memoryMb}`, file],
        cwd: dir,
        env: Object.fromEntries(hidden.map((key) => [key, ''])),
        signal,
        onOutput: ({ text }) => {
          size += Buffer.byteLength(text) + 1;
          if (size <= rules.outputBytes) output += `${text}\n`;
        },
      });
      const { exitCode } = await running.result;
      return { exitCode, output, truncated: size > rules.outputBytes } satisfies CodeResult;
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  },
};
