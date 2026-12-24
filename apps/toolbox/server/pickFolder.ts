import { join } from 'node:path';
import { runCommand } from 'process-host/node';

const SCRIPT = join(import.meta.dirname, 'pickFolder.ps1');

let open: Promise<string | null> | null = null;

/** 윈도우의 폴더 고르기 창. 그만두면 null. 이미 창이 떠 있으면 새로 띄우지 않고 그 답을 함께 기다린다 */
export function pickFolder(start: string, signal?: AbortSignal): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.reject(new Error('폴더 고르기 창은 윈도우에서만 뜹니다. toolbox.local.json에 적어 주세요.'));
  open ??= ask(start, signal).finally(() => (open = null));
  return open;
}

async function ask(start: string, signal?: AbortSignal): Promise<string | null> {
  const args = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT];
  const { result } = await runCommand('powershell.exe', { args, env: { TOOLBOX_START: start.replaceAll('/', '\\') }, signal });
  const { exitCode, output } = await result;
  const read = (source: 'stdout' | 'stderr') => output.filter((line) => line.source === source).map((line) => line.text).join('\n').trim();
  if (exitCode !== 0) throw new Error(`폴더 고르기 창을 띄우지 못했습니다. ${read('stderr').slice(0, 300)}`);
  return read('stdout') || null;
}
