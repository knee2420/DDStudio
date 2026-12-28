import { once } from 'node:events';
import { basename, extname } from 'node:path';
import { text } from 'node:stream/consumers';
import { z } from 'zod';
import { splitCommand, startProgram } from './program';

/** ACP의 `quota/status`가 주는 것과 같은 모양 */
export interface UsagePool {
  poolId: string;
  label: string;
  meters: { meterId: string; label: string; usedPercent: number | null; resetsAt: string | null }[];
}
interface UsageCommand {
  args: readonly string[];
  /** 찍힌 글을 남은 양으로. 모양이 다르면 던진다 */
  parse(output: string): UsagePool[];
}

const AntigravityUsage = z.object({
  command: z.object({
    data: z.object({
      groups: z.array(z.object({
        name: z.string(),
        buckets: z.array(z.object({ id: z.string(), name: z.string(), window: z.string().nullish(), remaining_fraction: z.number().nullish(), reset_time: z.string().nullish() })),
      })),
    }),
  }),
});
const WINDOWS: Record<string, string> = { weekly: '주간', '5h': '5시간' };

/** 남은 양을 대화 규약이 아니라 따로 둔 명령으로 알려 주는 프로그램. 늘어나면 여기에 더한다 */
const COMMANDS: Record<string, UsageCommand> = {
  agy: {
    args: ['usage', '--json'],
    parse: (output) =>
      AntigravityUsage.parse(JSON.parse(output)).command.data.groups.map(({ name, buckets }) => ({
        poolId: name,
        label: name,
        meters: buckets.map((bucket) => ({
          meterId: bucket.id,
          label: WINDOWS[bucket.window ?? ''] ?? bucket.name,
          // 알려 주지 않은 것을 다 남았다고 하지 않는다
          usedPercent: typeof bucket.remaining_fraction === 'number' ? (1 - bucket.remaining_fraction) * 100 : null,
          resetsAt: bucket.reset_time ?? null,
        })),
      })),
  },
};

/** 실행할 명령이 가리키는 프로그램에게 남은 양을 묻는다. 그런 명령이 없는 프로그램이면 null, 읽지 못하면 던진다 */
export async function readUsageByCommand(line: string, cwd: string, signal: AbortSignal): Promise<UsagePool[] | null> {
  const [program] = splitCommand(line);
  if (!program) return null;
  const command = COMMANDS[basename(program, extname(program)).toLowerCase()];
  if (!command) return null;
  signal.throwIfAborted();
  const { child, close } = await startProgram(program, command.args, cwd);
  signal.addEventListener('abort', close, { once: true });
  try {
    child.stdin.end();
    const [output, [code]] = await Promise.all([text(child.stdout), once(child, 'close')]);
    signal.throwIfAborted();
    if (code !== 0) throw new Error(`남은 양을 묻는 명령이 실패했습니다(${String(code)})`);
    return command.parse(output);
  } finally {
    signal.removeEventListener('abort', close);
    close();
  }
}
