import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { openLocalStore } from '../src/node';
import { useTempStore } from './tempStore';

const temp = useTempStore();

describe('conversations', () => {
  it('닫았다 다시 열어도 대화가 남아 있다', async () => {
    const dir = await temp.createDir();
    const first = await temp.open(dir);
    await first.conversations.createSession({ id: 's1', title: '첫 대화', workspacePath: 'C:/작업' });
    await first.conversations.appendMessage({ id: 'm1', sessionId: 's1', role: 'user', payload: { text: '안녕 👋' } });
    await first.close();

    const { conversations } = await temp.open(dir);
    expect(await conversations.listSessions()).toMatchObject([{ id: 's1', title: '첫 대화', workspacePath: 'C:/작업' }]);
    expect(await conversations.listMessages('s1')).toMatchObject([{ role: 'user', payload: { text: '안녕 👋' } }]);
  });

  it('세션을 지우면 메시지도 지워진다', async () => {
    const store = await temp.open(await temp.createDir());
    await store.conversations.createSession({ id: 's1', title: 'a' });
    await store.conversations.appendMessage({ id: 'm1', sessionId: 's1', role: 'user', payload: 1 });
    expect(await store.conversations.deleteSession('s1')).toBe(true);
    expect(await store.conversations.deleteSession('s1')).toBe(false);
    expect(store.diagnostics.overview().rowCounts.messages).toBe(0);
  });

  it('없는 세션의 메시지는 CONSTRAINT_VIOLATION이고 아무것도 남지 않는다', async () => {
    const store = await temp.open(await temp.createDir());
    await expect(
      store.conversations.appendMessage({ id: 'm1', sessionId: 'none', role: 'user', payload: null }),
    ).rejects.toMatchObject({ code: 'CONSTRAINT_VIOLATION' });
    expect(store.diagnostics.overview().rowCounts.messages).toBe(0);
  });

  it('메시지를 동시에 넣어도 트랜잭션이 섞이지 않는다', async () => {
    const store = await temp.open(await temp.createDir());
    await store.conversations.createSession({ id: 's1', title: 'a' });
    const jobs = Array.from({ length: 50 }, (_, i) =>
      store.conversations.appendMessage({ id: `m${i}`, sessionId: i % 10 === 0 ? 'none' : 's1', role: 'user', payload: i }),
    );
    const results = await Promise.allSettled(jobs);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(5);
    expect(await store.conversations.listMessages('s1')).toHaveLength(45);
  });

  it(':memory: DB로도 열린다', async () => {
    const store = await openLocalStore({ dbPath: ':memory:' });
    await store.conversations.createSession({ id: 's1', title: 'a' });
    expect(await store.conversations.listSessions()).toHaveLength(1);
    await expect(store.backup()).rejects.toMatchObject({ code: 'BACKUP_FAILED' });
    await store.close();
  });
});

describe('backup', () => {
  it('WAL에만 있는 최신 데이터까지 담는다', async () => {
    const store = await temp.open(await temp.createDir());
    await store.conversations.createSession({ id: 's1', title: 'a' });
    const file = await store.backup();
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare('select id from sessions').pluck().all()).toEqual(['s1']);
    copy.close();
  });
});
