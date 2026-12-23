import { copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { retryDelayMs } from '../src/core/repositories/taskRepo';
import type { LocalStore } from '../src/node';
import { useTempStore } from './tempStore';

const temp = useTempStore();
const LEASE = 10_000;
const START = 1_000_000;

describe('작업 대기열', () => {
  let clock = START;
  let dir: string;
  let store: LocalStore;

  const add = (id: string, options: Partial<Parameters<LocalStore['tasks']['enqueue']>[0]> = {}) =>
    store.tasks.enqueue({ id, kind: 'demo', payload: { id }, ...options });
  const claim = () => store.tasks.claimNext({ leaseMs: LEASE });

  beforeEach(async () => {
    clock = START;
    dir = await temp.createDir();
    store = await temp.open(dir, undefined, () => clock);
  });

  describe('선점', () => {
    it('실행 시각이 된 것부터, 같으면 넣은 순서로 준다', async () => {
      await add('b');
      await add('a');
      await add('later', { runAt: START + 500 });
      await add('early', { runAt: START - 1 });
      expect([(await claim())?.id, (await claim())?.id, (await claim())?.id, await claim()]).toEqual(['early', 'b', 'a', null]);
      clock += 500;
      expect(await claim()).toMatchObject({ id: 'later', status: 'running', attempts: 1, payload: { id: 'later' }, leaseExpiresAt: clock + LEASE });
    });

    it('동시에 선점해도 같은 작업을 두 번 주지 않는다', async () => {
      for (let i = 0; i < 20; i += 1) await add(`t${i}`);
      const claimed = await Promise.all(Array.from({ length: 30 }, claim));
      const ids = claimed.flatMap((t) => (t ? [t.id] : []));
      expect(ids).toHaveLength(20);
      expect(new Set(ids).size).toBe(20);
    });

    it('kinds로 고른 종류만 준다', async () => {
      await add('a', { kind: 'index' });
      await add('b', { kind: 'export' });
      expect((await store.tasks.claimNext({ leaseMs: LEASE, kinds: ['export'] }))?.id).toBe('b');
      expect(await store.tasks.claimNext({ leaseMs: LEASE, kinds: [] })).toBeNull();
    });
  });

  describe('중복 방지', () => {
    it('같은 키는 끝난 뒤에도 다시 들어가지 않고 기존 작업을 준다', async () => {
      const results = await Promise.all([add('a', { idempotencyKey: 'k' }), add('b', { idempotencyKey: 'k' })]);
      expect(results.map((r) => [r.task.id, r.created])).toEqual([['a', true], ['a', false]]);
      await store.tasks.complete((await claim())!);
      expect(await add('c', { idempotencyKey: 'k' })).toMatchObject({ created: false, task: { id: 'a', status: 'succeeded' } });
      expect(await store.tasks.list()).toHaveLength(1);
    });

    it('키가 없으면 각각 들어가고, id가 겹치면 CONSTRAINT_VIOLATION', async () => {
      await add('a');
      await add('b');
      expect(await store.tasks.list()).toHaveLength(2);
      await expect(add('a')).rejects.toMatchObject({ code: 'CONSTRAINT_VIOLATION' });
    });
  });

  describe('완료와 실패', () => {
    it('완료하면 실행 기록도 닫힌다', async () => {
      await add('a');
      const task = (await claim())!;
      clock += 30;
      expect(await store.tasks.complete(task)).toBe(true);
      expect(await store.tasks.complete(task)).toBe(false);
      expect(await store.tasks.get('a')).toMatchObject({ status: 'succeeded', leaseExpiresAt: null });
      expect(await store.tasks.listRuns('a')).toMatchObject([{ attempt: 1, status: 'succeeded', startedAt: START, finishedAt: START + 30 }]);
    });

    it('간격을 늘려 다시 시도하고, 횟수를 다 쓰면 failed로 끝난다', async () => {
      await add('a', { maxAttempts: 2 });
      expect(await store.tasks.fail((await claim())!, '첫 실패')).toMatchObject({ status: 'queued', runAt: START + 1000, error: '첫 실패' });
      expect(await claim()).toBeNull();
      clock += 1000;
      expect(await store.tasks.fail((await claim())!, '둘째 실패')).toMatchObject({ status: 'failed', attempts: 2, error: '둘째 실패' });
      clock += 1e9;
      expect(await claim()).toBeNull();
      expect((await store.tasks.listRuns('a')).map((r) => [r.status, r.error])).toEqual([['failed', '첫 실패'], ['failed', '둘째 실패']]);
    });

    it('retry: false면 바로 끝나고, retryAt이면 그때 다시 한다', async () => {
      await add('a');
      expect(await store.tasks.fail((await claim())!, 'x', { retry: false })).toMatchObject({ status: 'failed', attempts: 1 });
      await add('b');
      expect(await store.tasks.fail((await claim())!, 'x', { retryAt: START + 7 })).toMatchObject({ status: 'queued', runAt: START + 7 });
    });

    it('재시도 간격은 1초에서 두 배씩 늘고 5분을 넘지 않는다', () => {
      expect([1, 2, 3, 9, 10, 2000].map(retryDelayMs)).toEqual([1000, 2000, 4000, 256_000, 300_000, 300_000]);
    });
  });

  describe('취소', () => {
    it('대기·실행 중이면 취소되고, 실행하던 처리기의 완료는 무시된다', async () => {
      await add('a');
      const task = (await claim())!;
      await add('b');
      expect(await store.tasks.cancel('b')).toBe(true);
      expect(await store.tasks.cancel('a')).toBe(true);
      expect(await store.tasks.complete(task)).toBe(false);
      expect(await store.tasks.extendLease(task, LEASE)).toBe(false);
      expect(await store.tasks.get('a')).toMatchObject({ status: 'cancelled' });
      expect(await store.tasks.listRuns('a')).toMatchObject([{ status: 'cancelled' }]);
      expect(await store.tasks.cancel('a')).toBe(false);
      expect(await store.tasks.cancel('none')).toBe(false);
      expect(await claim()).toBeNull();
    });
  });

  describe('복구', () => {
    it('실행 도중 강제 종료되어도 다시 열면 작업이 돌아온다', async () => {
      await add('a');
      await claim();
      // 닫지 않은 DB 파일을 그대로 복사해 전원이 나간 순간의 디스크 상태를 만든다
      const crashed = await temp.createDir();
      for (const suffix of ['', '-wal']) await copyFile(join(dir, `store.db${suffix}`), join(crashed, `store.db${suffix}`));
      expect(existsSync(join(crashed, 'store.db-wal'))).toBe(true);

      const reopened = await temp.open(crashed, undefined, () => clock);
      expect(await reopened.tasks.get('a')).toMatchObject({ status: 'running' });
      expect(await reopened.tasks.recover('all')).toEqual({ requeued: 1, failed: 0 });
      expect(await reopened.tasks.recover('all')).toEqual({ requeued: 0, failed: 0 });
      expect(await reopened.tasks.claimNext({ leaseMs: LEASE })).toMatchObject({ id: 'a', attempts: 2 });
      expect((await reopened.tasks.listRuns('a')).map((r) => r.status)).toEqual(['interrupted', 'running']);
    });

    it('앱을 계속 죽이는 작업은 횟수를 다 쓰면 failed로 끝난다', async () => {
      await add('a', { maxAttempts: 2 });
      await claim();
      expect(await store.tasks.recover('all')).toEqual({ requeued: 1, failed: 0 });
      await claim();
      expect(await store.tasks.recover('all')).toEqual({ requeued: 0, failed: 1 });
      expect(await store.tasks.get('a')).toMatchObject({ status: 'failed', attempts: 2 });
    });

    it('expired는 선점이 만료된 것만 거두고, 늦게 온 예전 처리기의 결과는 무시한다', async () => {
      await add('slow');
      await add('alive');
      const slow = (await claim())!;
      const alive = (await claim())!;
      clock += LEASE - 1;
      expect(await store.tasks.recover('expired')).toEqual({ requeued: 0, failed: 0 });
      expect(await store.tasks.extendLease(alive, LEASE)).toBe(true);
      clock += 1;
      expect(await store.tasks.recover('expired')).toEqual({ requeued: 1, failed: 0 });

      const again = (await claim())!;
      expect(again).toMatchObject({ id: 'slow', attempts: 2 });
      expect(await store.tasks.complete(slow)).toBe(false);
      expect(await store.tasks.fail(slow, '늦은 실패')).toBeNull();
      expect(await store.tasks.get('slow')).toMatchObject({ status: 'running', attempts: 2 });
      expect(await store.tasks.complete(again)).toBe(true);
      expect(await store.tasks.complete(alive)).toBe(true);
    });
  });

  it('목록은 최근 것부터, 상태로 거를 수 있다', async () => {
    await add('a');
    await add('b');
    await claim();
    expect((await store.tasks.list()).map((t) => t.id)).toEqual(['b', 'a']);
    expect((await store.tasks.list({ status: 'queued' })).map((t) => t.id)).toEqual(['b']);
    expect((await store.tasks.list({ limit: 1, offset: 1 })).map((t) => t.id)).toEqual(['a']);
  });
});
