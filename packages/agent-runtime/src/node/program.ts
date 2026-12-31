import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { statSync } from 'node:fs';
import { delimiter, extname, isAbsolute, join } from 'node:path';

/** `"C:\Program Files\a.exe" acp --stdio`를 나눈다 */
export function splitCommand(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|(\S+)/g)].map(([, quoted, plain]) => quoted ?? plain!);
}

/** 윈도우/유닉스 모두 PATH와 절대 경로에서 실행 파일을 찾는다 */
function findProgram(program: string): string | null {
  if (!program) return null;
  const names = process.platform === 'win32' && !extname(program) ? ['.exe', '.cmd', '.bat'].map((extension) => program + extension) : [program];
  const folders = isAbsolute(program) ? [''] : (process.env['PATH'] ?? '').split(delimiter).filter(Boolean);
  for (const folder of folders) for (const name of names) if (statSync(join(folder, name), { throwIfNoEntry: false })?.isFile()) return join(folder, name);
  return null;
}

/** 실행할 명령의 첫 프로그램이 이 컴퓨터에 설치되어 있는지 확인한다 */
export function isProgramInstalled(line: string): boolean {
  const [program] = splitCommand(line);
  return program ? findProgram(program) !== null : false;
}

export interface Program {
  readonly child: ChildProcessWithoutNullStreams;
  /** 끈다. 여러 번 불러도 된다 */
  close(): void;
}

/** 프로그램을 켠다. 뜨지 않으면 던진다 */
export async function startProgram(program: string, args: readonly string[], cwd: string): Promise<Program> {
  const found = findProgram(program);
  if (found === null) throw new Error(`프로그램을 찾지 못했습니다: ${program}`);
  const isScript = /\.(cmd|bat)$/i.test(found);
  const child = isScript
    ? spawn(`"${found}" ${args.map((arg) => `"${arg.replaceAll('"', '')}"`).join(' ')}`, { cwd, shell: true, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    : spawn(found, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  // 읽지 않으면 가득 차서 멈춘다
  child.stderr.resume();
  child.stdin.on('error', () => undefined);
  try {
    await once(child, 'spawn');
  } catch (error) {
    throw new Error(`프로그램을 켜지 못했습니다: ${program}`, { cause: error });
  }
  child.on('error', () => undefined);
  return { child, close: () => end(child, isScript) };
}

function end(child: ChildProcessWithoutNullStreams, isScript: boolean): void {
  if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  // 스크립트로 띄운 것은 그 안에서 뜬 진짜 프로그램까지 꺼야 한다
  if (isScript) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  else child.kill();
}
