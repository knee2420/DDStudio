import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import { createOutsideWatcher, listProcesses, type ProcessRow } from '../src/node';

const row = (pid: number, parentPid: number, name: string, startedAt = pid): ProcessRow => ({ pid, parentPid, name, startedAt, bytes: 50 * 1024 * 1024 });

it('우리가 띄운 바깥 프로그램만 세고, 띄운 쪽이 끝나 홀로 남아도 잊지 않는다', async () => {
  const app = row(1, 0, 'app.exe');
  const tab = row(2, 1, 'app.exe');
  const shell = row(3, 2, 'cmd.exe');
  const agent = row(4, 3, 'agent.exe');
  // 우리가 끝난 번호 9를 다시 쓴 것의 자식이라, 켜진 때가 부모보다 앞선다
  const stranger = row(6, 7, 'other.exe', 1);
  const reused = row(7, 1, 'late.exe', 100);
  let rows = [app, tab, shell, agent, stranger, reused, row(8, 1, 'powershell.exe')];
  const read = createOutsideWatcher({ root: 1, known: () => new Set([2]), list: async () => ({ rows, readerPid: 8 }) });
  expect(await read()).toEqual([
    { pid: 3, name: 'cmd.exe', memoryMB: 50, orphan: false },
    { pid: 4, name: 'agent.exe', memoryMB: 50, orphan: false },
    { pid: 7, name: 'late.exe', memoryMB: 50, orphan: false },
  ]);
  rows = [app, tab, agent, stranger];
  expect(await read()).toEqual([{ pid: 4, name: 'agent.exe', memoryMB: 50, orphan: true }]);
  // 같은 번호를 다른 프로그램이 쓰면 우리 것이 아니다
  rows = [app, tab, row(4, 3, 'agent.exe', 500)];
  expect(await read()).toEqual([]);
});

it('진짜 프로세스를 읽는다', { timeout: 40_000 }, async () => {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true });
  await once(child, 'spawn');
  try {
    const { rows } = await listProcesses();
    const found = rows.find(({ pid }) => pid === child.pid);
    expect(found).toMatchObject({ parentPid: process.pid });
    expect(found!.bytes).toBeGreaterThan(1_000_000);
  } finally {
    child.kill();
  }
});
