import { execFile } from 'node:child_process';

export interface OutsideProcess {
  pid: number;
  /** 실행 파일의 이름. 명령줄은 비밀이 들어 있을 수 있어 읽지 않는다 */
  name: string;
  memoryMB: number;
  /** 띄운 쪽이 먼저 끝나 홀로 남았다 */
  orphan: boolean;
}
export interface ProcessRow {
  pid: number;
  parentPid: number;
  name: string;
  bytes: number;
  /** 켜진 때. 번호는 다시 쓰이므로 이것과 함께 본다. 모르면 0 */
  startedAt: number;
}

const TIMEOUT_MS = 20_000;
const WINDOWS = `$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,PrivatePageCount,CreationDate | ForEach-Object { '{0}|{1}|{2}|{3}|{4}' -f $_.ProcessId,$_.ParentProcessId,$_.PrivatePageCount,$(if($_.CreationDate){$_.CreationDate.ToFileTimeUtc()}else{0}),$_.Name }`;

/** 컴퓨터에서 도는 것 모두. 읽는 데 1초쯤 걸리므로 가끔만 부른다 */
export function listProcesses(): Promise<{ rows: ProcessRow[]; readerPid: number }> {
  return new Promise((resolve, reject) => {
    const isWindows = process.platform === 'win32';
    const [program, args] = isWindows ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS]] : ['ps', ['-axo', 'pid=,ppid=,rss=,comm=']];
    const child = execFile(program, args, { windowsHide: true, timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (error, text) => {
      if (error) return reject(error);
      resolve({ rows: text.split('\n').flatMap((line) => (isWindows ? readWindows(line) : readUnix(line))), readerPid: child.pid ?? 0 });
    });
  });
}
function readWindows(line: string): ProcessRow[] {
  const [pid, parentPid, bytes, startedAt, ...name] = line.trim().split('|');
  return name.length > 0 ? [{ pid: Number(pid), parentPid: Number(parentPid), bytes: Number(bytes), startedAt: Number(startedAt), name: name.join('|') }] : [];
}
function readUnix(line: string): ProcessRow[] {
  const [, pid, parentPid, kb, path] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line) ?? [];
  return path ? [{ pid: Number(pid), parentPid: Number(parentPid), bytes: Number(kb) * 1024, startedAt: 0, name: path.split('/').at(-1)! }] : [];
}

export interface OutsideWatcherOptions {
  /** 이 프로세스가 띄운 것과, 그것이 다시 띄운 것을 본다. 기본은 자기 */
  root?: number;
  /** 우리 것으로 이미 세고 있는 것. 이것이 띄운 것은 본다 */
  known?: () => ReadonlySet<number>;
  list?: typeof listProcesses;
}

/** 우리가 띄웠지만 우리가 재지 않는 프로그램. 한 번 본 것은 띄운 쪽이 끝나도 살아 있는 동안 잊지 않는다 */
export function createOutsideWatcher({ root = process.pid, known = () => new Set(), list = listProcesses }: OutsideWatcherOptions = {}): () => Promise<OutsideProcess[]> {
  const seen = new Set<string>();
  const keyOf = ({ pid, startedAt, name }: ProcessRow) => `${pid}/${startedAt}/${name}`;
  return async () => {
    const { rows, readerPid } = await list();
    const byPid = new Map(rows.map((row) => [row.pid, row]));
    const own = byPid.get(root);
    const ours = known();
    const isBelow = (row: ProcessRow): boolean => {
      const path = new Set<number>();
      for (let at: ProcessRow | undefined = row; at && !path.has(at.pid); ) {
        if (at.pid === readerPid) return false;
        if (at.pid === root) return at !== row;
        path.add(at.pid);
        const parent = byPid.get(at.parentPid);
        // 부모가 끝난 뒤 다른 것이 그 번호를 쓰고 있다
        if (parent && parent.startedAt > at.startedAt) return false;
        at = parent;
      }
      return false;
    };
    const isOutside = ({ pid, name }: ProcessRow) => !ours.has(pid) && name !== own?.name && name !== 'conhost.exe';
    const found = rows.flatMap((row): OutsideProcess[] => {
      const below = isOutside(row) && isBelow(row);
      if (!below && !seen.has(keyOf(row))) return [];
      seen.add(keyOf(row));
      return [{ pid: row.pid, name: row.name, memoryMB: Number((row.bytes / 1024 / 1024).toFixed(1)), orphan: !below }];
    });
    const alive = new Set(rows.map(keyOf));
    for (const key of seen) if (!alive.has(key)) seen.delete(key);
    return found;
  };
}
