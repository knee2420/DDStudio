import { describe, expect, it, vi } from 'vitest';
import { PEOPLE } from '../dev/people';
import { AuthError, createAuthSession } from '../src/index';
import { createLocalProvider } from '../src/providers/local/index';

const MINUTE = 60_000;
function start({ isStoreBroken = false } = {}) {
  const clock = { now: Date.UTC(2027, 1, 3) };
  const box = { saved: null as string | null };
  const store = {
    read: async () => box.saved,
    write: async (value: string) => {
      if (isStoreBroken) throw new Error('잠글 수 없음');
      box.saved = value;
    },
    clear: async () => void (box.saved = null),
  };
  const local = createLocalProvider({ pick: () => PEOPLE.개인, lifeMs: 60 * MINUTE, now: () => clock.now });
  const open = () => createAuthSession({ provider: local, store, now: () => clock.now });
  return { clock, box, store, local, open, session: open() };
}

describe('로그인 상태', () => {
  it('들어가고, 다시 켜도 이어지고, 나가면 지운다', async () => {
    const { session, open, box, local } = start();
    const seen: string[] = [];
    session.subscribe(() => seen.push(session.getState().status));
    await session.signIn();
    expect(seen).toEqual(['signing_in', 'signed_in']);
    expect(session.getState()).toEqual({ status: 'signed_in', identity: PEOPLE.개인, isRemembered: true });

    local.control.isOnline = false;
    const again = open();
    await again.restore();
    expect(again.getState()).toMatchObject({ status: 'signed_in', identity: { name: '한가람' } });
    await again.signOut();
    expect(again.getState()).toEqual({ status: 'signed_out', reason: 'none' });
    expect(box.saved).toBeNull();
  });
  it('이름과 이메일을 고치면 바로 보이고, 다시 켜도 남고, 번호와 토큰은 그대로다', async () => {
    const { session, open, clock } = start();
    await expect(session.updateProfile({ name: '가' })).rejects.toMatchObject({ code: 'expired' });
    await session.signIn();
    const token = await session.getAccessToken();
    await session.updateProfile({ name: '새 이름', email: null });
    const changed = { ...PEOPLE.개인, name: '새 이름', email: null };
    expect(session.getState()).toMatchObject({ status: 'signed_in', identity: changed });
    expect(await session.getAccessToken()).toBe(token);
    const again = open();
    await again.restore();
    expect(again.getState()).toMatchObject({ identity: changed });

    // 토큰을 새로 받는 도중에 고쳐도 둘 다 남는다
    clock.now += 60 * MINUTE;
    const [fresh] = await Promise.all([session.getAccessToken(), session.updateProfile({ name: '또 새 이름' })]);
    expect(fresh).not.toBe(token);
    expect(await session.getAccessToken()).toBe(fresh);
    expect(session.getState()).toMatchObject({ identity: { name: '또 새 이름', email: null } });
  });
  it('고치는 길이 없는 방식이면 그렇다고 한다', async () => {
    const { local, store } = start();
    const session = createAuthSession({ provider: { id: 'local', signIn: local.signIn, refresh: local.refresh }, store });
    await session.signIn();
    expect(session.canUpdateProfile).toBe(false);
    await expect(session.updateProfile({ name: '가' })).rejects.toMatchObject({ code: 'failed' });
  });
  it('상태에는 토큰이 없다', async () => {
    const { session } = start();
    await session.signIn();
    expect(JSON.stringify(session.getState())).not.toContain(await session.getAccessToken());
  });
  it('간직하지 못해도 이번에는 쓸 수 있고, 그렇다고 알린다', async () => {
    const { session } = start({ isStoreBroken: true });
    await session.signIn();
    expect(session.getState()).toMatchObject({ status: 'signed_in', isRemembered: false });
  });
  it.each(['깨진 글', '{"providerId":"other"}', '{}'])('알아볼 수 없는 기록은 버린다: %s', async (text) => {
    const { session, box } = start();
    box.saved = text;
    await session.restore();
    expect(session.getState().status).toBe('signed_out');
    expect(box.saved).toBeNull();
  });
  it('그만둔 뒤에 온 로그인은 쓰지 않고 서버에서도 끊는다', async () => {
    const { local, store, clock } = start();
    let finish = () => {};
    const signOut = vi.fn(local.signOut);
    const slow = createAuthSession({
      store, now: () => clock.now,
      provider: { ...local, signOut, signIn: async (signal) => (await new Promise<void>((resolve) => (finish = resolve)), local.signIn(new AbortController().signal).finally(() => void signal)) },
    });
    const signing = slow.signIn();
    slow.cancelSignIn();
    finish();
    await expect(signing).rejects.toMatchObject({ code: 'cancelled' });
    expect(slow.getState().status).toBe('signed_out');
    expect(signOut).toHaveBeenCalledOnce();
  });
});

describe('토큰', () => {
  it('기한이 가까우면 새로 받고, 한꺼번에 불러도 한 번만 묻는다', async () => {
    const { session, clock, local, box } = start();
    await session.signIn();
    const first = await session.getAccessToken();
    clock.now += 58 * MINUTE;
    expect(await session.getAccessToken()).toBe(first);
    clock.now += 1.5 * MINUTE;
    const next = await Promise.all(Array.from({ length: 5 }, () => session.getAccessToken()));
    expect(new Set(next).size).toBe(1);
    expect(next[0]).not.toBe(first);
    expect(local.control.issued()).toBe(2);
    expect(box.saved).toContain(next[0]);
  });
  it('닿지 않아도 로그인은 그대로고, 남은 동안은 쓰던 것을 준다', async () => {
    const { session, clock, local } = start();
    await session.signIn();
    const first = await session.getAccessToken();
    local.control.isOnline = false;
    clock.now += 59.5 * MINUTE;
    expect(await session.getAccessToken()).toBe(first);
    clock.now += MINUTE;
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'offline' });
    expect(session.getState().status).toBe('signed_in');
    local.control.isOnline = true;
    expect(await session.getAccessToken()).not.toBe(first);
  });
  it('서버가 끊었으면 나가고 까닭을 남긴다', async () => {
    const { session, clock, local, box } = start();
    await session.signIn();
    local.control.revokeAll();
    clock.now += 61 * MINUTE;
    await expect(session.getAccessToken()).rejects.toBeInstanceOf(AuthError);
    expect(session.getState()).toEqual({ status: 'signed_out', reason: 'expired' });
    expect(box.saved).toBeNull();
  });
  it('새로 받는 사이에 나가면 되살아나지 않는다', async () => {
    const { session, clock, box } = start();
    await session.signIn();
    clock.now += 61 * MINUTE;
    const asking = session.getAccessToken();
    await session.signOut();
    await expect(asking).rejects.toMatchObject({ code: 'cancelled' });
    expect(session.getState().status).toBe('signed_out');
    expect(box.saved).toBeNull();
  });
});
