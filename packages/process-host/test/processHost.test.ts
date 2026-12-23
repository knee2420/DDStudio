import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProcessHost, type ProcessHost, type ProcessHostOptions, type ProcessState } from '../src/index';
import { nodeProcess } from '../src/node';

const modulePath = join(import.meta.dirname, '..', 'dev', 'sandboxWorker.ts');
const hosts: ProcessHost[] = [];

function open(options: Partial<ProcessHostOptions> & { args?: string[] } = {}) {
  const { args, ...rest } = options;
  const host = createProcessHost({ launch: nodeProcess({ modulePath, args }), restart: { baseDelayMs: 20 }, ...rest });
  const states: ProcessState[] = [];
  host.onStatusChange((s) => states.push(s.state));
  hosts.push(host);
  return { host, states };
}
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.stop()));
});

describe('process-host (실제 하위 프로세스)', () => {
  it('시작해서 요청을 주고받고 정상 종료한다', async () => {
    const { host, states } = open();
    await host.start();
    const { pid } = host.status();
    expect(await host.request('echo', { 한글: ['값', 1, null] })).toEqual({ 한글: ['값', 1, null] });
    await host.stop();
    expect(states).toEqual(['starting', 'running', 'stopping', 'stopped']);
    expect(host.status().lastExit?.code).toBe(0);
    expect(alive(pid!)).toBe(false);
    await expect(host.request('echo')).rejects.toMatchObject({ code: 'not_running' });
  });

  it('하위 프로세스가 던진 에러와 없는 메서드를 알려 준다', async () => {
    const { host } = open();
    await host.start();
    await expect(host.request('fail')).rejects.toMatchObject({ code: 'remote_error', message: expect.stringContaining('일부러 낸 에러') });
    await expect(host.request('nope')).rejects.toMatchObject({ code: 'remote_error' });
    expect(host.status().state).toBe('running');
  });

  it('취소와 시간 초과는 바로 돌아오고, 하위 프로세스의 일도 멈춘다', async () => {
    const { host } = open();
    const notified = vi.fn();
    host.onNotification(notified);
    await host.start();

    const abort = new AbortController();
    const slow = host.request('slow', { ms: 60_000 }, { signal: abort.signal });
    setTimeout(() => abort.abort(), 50);
    await expect(slow).rejects.toMatchObject({ code: 'cancelled' });
    await vi.waitFor(() => expect(notified).toHaveBeenCalledTimes(1));

    await expect(host.request('slow', { ms: 60_000 }, { timeoutMs: 50 })).rejects.toMatchObject({ code: 'timeout' });
    await vi.waitFor(() => expect(notified).toHaveBeenCalledTimes(2));
    expect(await host.request('echo', 1)).toBe(1);
  });

  it('갑자기 죽으면 기다리던 요청을 실패시키고 다시 시작한다', async () => {
    const { host, states } = open();
    await host.start();
    const first = host.status().pid;
    const waiting = host.request('slow', { ms: 60_000 });
    waiting.catch(() => undefined);
    await expect(host.request('crash')).rejects.toMatchObject({ code: 'process_exited' });
    await expect(waiting).rejects.toMatchObject({ code: 'process_exited' });
    await vi.waitFor(() => expect(host.status().state).toBe('running'), 8000);
    expect(states).toEqual(['starting', 'running', 'restarting', 'running']);
    expect(host.status()).toMatchObject({ restarts: 1, lastExit: { code: 7 } });
    expect(host.status().pid).not.toBe(first);
  });

  it('계속 죽으면 정한 횟수에서 멈추고 start가 실패한다', async () => {
    const { host } = open({ args: ['--crash-on-start'], restart: { baseDelayMs: 5, maxRestarts: 2 } });
    await expect(host.start()).rejects.toMatchObject({ code: 'start_failed' });
    expect(host.status()).toMatchObject({ state: 'failed', restarts: 2, lastExit: { code: 9 } });
  });

  it('멈춘 프로세스를 찾아 다시 시작한다', async () => {
    const { host } = open({ health: { intervalMs: 50, timeoutMs: 1500 } });
    await host.start();
    host.request('hang').catch(() => undefined);
    await vi.waitFor(() => expect(host.status()).toMatchObject({ state: 'running', restarts: 1 }), 10_000);
  });

  it('응답하지 않는 프로세스는 손자까지 강제로 끝낸다', async () => {
    const { host } = open({ stopTimeoutMs: 200 });
    await host.start();
    const pid = host.status().pid!;
    const grandchild = await host.request<number>('spawnChild');
    expect(alive(grandchild)).toBe(true);
    host.request('hang').catch(() => undefined);
    await host.stop();
    expect(alive(pid)).toBe(false);
    await vi.waitFor(() => expect(alive(grandchild)).toBe(false), 5000);
  });

  it('시작하는 중에 멈추면 다시 살아나지 않는다', async () => {
    const { host } = open();
    const starting = host.start();
    starting.catch(() => undefined);
    await host.stop();
    await expect(starting).rejects.toMatchObject({ code: 'cancelled' });
    expect(host.status()).toMatchObject({ state: 'stopped', pid: undefined });
  });

  it('메시지를 자세히 추적한다', async () => {
    const onTrace = vi.fn();
    const { host } = open({ onTrace });
    await host.start();
    await host.request('echo', '추적할 값');
    expect(JSON.stringify(onTrace.mock.calls)).toContain('추적할 값');
  });
});
