import { spawn } from 'node:child_process';

/** 손자 프로세스까지 끝낸다. POSIX에서는 detached로 띄워 pid가 그룹 번호와 같아야 한다. */
export function killTree(pid: number, fallback: () => void = () => undefined): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
      .on('error', fallback)
      .on('exit', (code) => code !== 0 && fallback());
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    fallback();
  }
}
