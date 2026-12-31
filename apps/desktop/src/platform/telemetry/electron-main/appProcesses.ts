import { app, session, webContents } from 'electron';
import type { Diagnostics } from '../common/telemetry';

/** 웹을 보이는 프로세스가 누구의 것인지. 이름이 모두 `Tab`이면 숨은 창이 남아도 알 수 없다 */
function webRoles(): ReadonlyMap<number, 'WebTab' | 'WebPage'> {
  const roles = new Map<number, 'WebTab' | 'WebPage'>();
  for (const contents of webContents.getAllWebContents()) {
    if (contents.isDestroyed() || contents.session === session.defaultSession) continue;
    roles.set(contents.getOSProcessId(), contents.getType() === 'webview' ? 'WebTab' : 'WebPage');
  }
  return roles;
}

/** `WebPage` 에이전트가 보는 숨은 창 · `WebTab` 앱 안의 웹 탭 · `Tab` 앱의 화면 */
export function readAppProcesses(): Diagnostics['processes'] {
  const roles = webRoles();
  return app.getAppMetrics().map(({ type, pid, cpu, memory }) => ({
    type: roles.get(pid) ?? type,
    pid,
    cpuPercent: cpu.percentCPUUsage,
    memoryMB: memory.workingSetSize / 1024,
    // Windows에서만 알려 준다
    privateMB: memory.privateBytes === undefined ? null : memory.privateBytes / 1024,
  }));
}
export const countHiddenPages = (): number => webContents.getAllWebContents().filter((contents) => !contents.isDestroyed() && contents.session !== session.defaultSession && contents.getType() === 'window').length;
