import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { openLocalStore } from '../src/node';
import { SCHEMA } from '../dev/schema';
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
    const store = await openLocalStore({ dbPath: ':memory:', ...SCHEMA });
    await store.conversations.createSession({ id: 's1', title: 'a' });
    expect(await store.conversations.listSessions()).toHaveLength(1);
    await expect(store.backup()).rejects.toMatchObject({ code: 'BACKUP_FAILED' });
    await store.close();
  });

  it('소유자(owner_id 기본 local)·유형(kind)·부모 계층·고정·보관·미확인·본문 검색을 지원한다', async () => {
    const store = await openLocalStore({ dbPath: ':memory:', ...SCHEMA });
    const { conversations } = store;

    const localChat = await conversations.createSession({ id: 's-local', title: '로컬 대화', workspacePath: 'ws-1' });
    expect(localChat).toMatchObject({ ownerId: 'local', kind: 'chat', parentSessionId: '', targetUri: '', archived: false, pinned: false, unread: false });

    await conversations.createSession({ id: 's-user-a', title: '사용자 A 메인', workspacePath: 'ws-1', ownerId: 'user-a' });
    await conversations.createSession({ id: 's-user-a-sub', title: '웹 조사 보조', workspacePath: 'ws-1', ownerId: 'user-a', kind: 'subagent', parentSessionId: 's-user-a', metadata: { role: 'researcher' } });
    await conversations.createSession({ id: 's-user-a-inline', title: '문단 다듬기', workspacePath: 'ws-1', ownerId: 'user-a', kind: 'inline', targetUri: 'notes/intro.md' });
    await conversations.createSession({ id: 's-user-b', title: '사용자 B 비공개', workspacePath: 'ws-1', ownerId: 'user-b' });

    await conversations.appendMessage({ id: 'm-a1', sessionId: 's-user-a', role: 'user', payload: { text: '예산 12억 검토해줘' } });
    await conversations.appendMessage({ id: 'm-b1', sessionId: 's-user-b', role: 'user', payload: { text: '예산 12억 비밀' } });

    expect((await conversations.listSessions({ workspacePath: 'ws-1', ownerId: 'local' })).map((s) => s.id)).toEqual(['s-local']);
    expect((await conversations.listSessions({ workspacePath: 'ws-1', ownerId: 'user-a' })).map((s) => s.id).sort()).toEqual(['s-user-a', 's-user-a-inline', 's-user-a-sub']);
    expect((await conversations.listSessions({ workspacePath: 'ws-1', ownerId: 'user-a', kind: 'inline' })).map((s) => s.id)).toEqual(['s-user-a-inline']);
    expect((await conversations.listSessions({ workspacePath: 'ws-1', ownerId: 'user-a', parentSessionId: 's-user-a' })).map((s) => s.id)).toEqual(['s-user-a-sub']);

    expect(await conversations.updateSession('s-user-a-inline', { pinned: true, unread: true, archived: true, targetUri: '옮긴.md' })).toBe(true);
    expect((await conversations.getSession('s-user-a-inline'))?.targetUri).toBe('옮긴.md');
    const updated = (await conversations.listSessions({ workspacePath: 'ws-1', ownerId: 'user-a' }))[0]!;
    expect(updated).toMatchObject({ id: 's-user-a-inline', pinned: true, unread: true, archived: true });

    const hitsA = await conversations.searchSessions({ query: '12억', workspacePath: 'ws-1', ownerId: 'user-a' });
    expect(hitsA.map((s) => s.id)).toEqual(['s-user-a']);
    const hitsB = await conversations.searchSessions({ query: '12억', workspacePath: 'ws-1', ownerId: 'user-b' });
    expect(hitsB.map((s) => s.id)).toEqual(['s-user-b']);

    await store.close();
  });

  it('번호로 찾고, 한 소유자의 세션을 모두 넘긴다. 다른 소유자의 것과 차례는 그대로다', async () => {
    const { conversations } = await temp.open(await temp.createDir());
    await conversations.createSession({ id: 'old', title: '예전', pinned: true });
    await conversations.createSession({ id: 'b', title: '나', ownerId: 'user-b' });
    const before = await conversations.getSession('old');
    expect(await conversations.changeOwner('local', 'user-a')).toBe(1);
    expect(await conversations.changeOwner('local', 'user-b')).toBe(0);
    expect(await conversations.getSession('old')).toEqual({ ...before, ownerId: 'user-a' });
    expect(await conversations.getSession('b')).toMatchObject({ ownerId: 'user-b' });
    expect(await conversations.getSession('none')).toBeNull();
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
