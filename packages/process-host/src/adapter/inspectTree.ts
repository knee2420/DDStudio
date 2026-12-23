import pidtree from 'pidtree';
import pidusage from 'pidusage';

export interface ProcessUsage {
  pid: number;
  parentPid: number;
  /** 코어 하나를 다 쓰면 100. 여러 개를 쓰면 넘는다 */
  cpuPercent: number;
  memoryBytes: number;
}

/**
 * 프로세스와 거기에 딸린 프로그램의 사용량. 끝난 프로세스면 빈 목록이다.
 * Windows에서는 1초 넘게 걸리므로 몇 초에 한 번만 부른다. cpuPercent는 같은 pid를 두 번째 부를 때부터 최근 값이다.
 */
export async function inspectTree(pid: number): Promise<ProcessUsage[]> {
  const tree = await pidtree(pid, { root: true, advanced: true }).catch(() => []);
  if (tree.length === 0) return [];
  // 세는 사이에 끝난 프로세스는 빠진다
  const usage: Record<string, { cpu: number; memory: number } | undefined> = await pidusage(tree.map((p) => p.pid)).catch(() => ({}));
  return tree.flatMap((p) => {
    const found = usage[p.pid];
    return found ? [{ pid: p.pid, parentPid: p.ppid, cpuPercent: found.cpu, memoryBytes: found.memory }] : [];
  });
}
