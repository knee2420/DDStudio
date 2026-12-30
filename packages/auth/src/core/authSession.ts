import { z } from 'zod';
import { AuthError } from '../contract/errors';
import { Identity, type ProfileChange } from '../contract/identity';
import { SignedIn, type AuthProvider } from '../contract/provider';
import type { TokenStore } from '../contract/tokenStore';

export type AuthState =
  | { status: 'signed_out'; /** 저절로 풀렸으면 expired */ reason: 'none' | 'expired' }
  | { status: 'signing_in' }
  /** isRemembered가 false면 앱을 껐다 켤 때 다시 로그인한다 */
  | { status: 'signed_in'; identity: Identity; isRemembered: boolean };

export interface AuthSessionOptions {
  provider: AuthProvider;
  store: TokenStore;
  /** 기한이 이만큼 남으면 미리 새로 받는다 */
  refreshAheadMs?: number;
  now?: () => number;
}

const Saved = SignedIn.extend({ providerId: z.string() });

/** 로그인 상태 하나를 맡는다. 토큰은 상태에 넣지 않고 getAccessToken으로만 내준다 */
export function createAuthSession({ provider, store, refreshAheadMs = 60_000, now = Date.now }: AuthSessionOptions) {
  const listeners = new Set<() => void>();
  let state: AuthState = { status: 'signed_out', reason: 'none' };
  let current: SignedIn | null = null;
  let signingIn: AbortController | null = null;
  let refreshing: Promise<SignedIn> | null = null;
  /** 저장은 부른 순서대로 한다. 늦게 끝난 쓰기가 로그아웃을 되돌리지 않는다 */
  let saving: Promise<unknown> = Promise.resolve();

  const setState = (next: AuthState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  const save = (work: () => Promise<void>): Promise<boolean> => {
    const done = saving.then(work).then(() => true, () => false);
    saving = done;
    return done;
  };
  const forget = () => save(() => store.clear());
  const remember = (value: SignedIn) => save(() => store.write(JSON.stringify({ providerId: provider.id, ...value })));

  function leave(reason: 'none' | 'expired'): Promise<boolean> {
    signingIn?.abort();
    [signingIn, refreshing, current] = [null, null, null];
    setState({ status: 'signed_out', reason });
    return forget();
  }
  async function enter(value: SignedIn): Promise<void> {
    current = value;
    const isRemembered = await remember(value);
    // 옛 토큰이 남아 있으면 다음에 켤 때 헛돈다
    if (!isRemembered && current === value) await forget();
    if (current === value) setState({ status: 'signed_in', identity: value.identity, isRemembered });
  }

  /** 여러 곳에서 한꺼번에 불러도 서버에는 한 번만 묻는다 */
  function refresh(from: SignedIn): Promise<SignedIn> {
    const work = async () => {
      try {
        const next = SignedIn.parse(await provider.refresh(from));
        if (current !== from) throw await abandon(next);
        await enter(next);
        return next;
      } catch (error) {
        if (current === from && error instanceof AuthError && error.code === 'expired') await leave('expired');
        throw error;
      }
    };
    const mine = work();
    const finish = () => void (refreshing === mine && (refreshing = null));
    mine.then(finish, finish);
    return (refreshing = mine);
  }
  /** 그만둔 뒤에 온 로그인. 서버에 살아 있는 채로 두지 않는다 */
  async function abandon(value: SignedIn): Promise<AuthError> {
    await provider.signOut?.(value).catch(() => undefined);
    return new AuthError('cancelled', '그사이 그만두었습니다');
  }

  return {
    getState: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** 앱을 켤 때 부른다. 서버에 묻지 않으므로 인터넷이 없어도 된다 */
    async restore(): Promise<void> {
      if (state.status !== 'signed_out') return;
      const before = state;
      const text = await store.read().catch(() => null);
      if (text === null || state !== before) return;
      let saved: z.infer<typeof Saved> | null = null;
      try {
        saved = Saved.parse(JSON.parse(text));
      } catch {
        // 알아볼 수 없는 것은 없는 것과 같다
      }
      if (saved?.providerId !== provider.id) return void (await forget());
      current = { identity: saved.identity, tokens: saved.tokens };
      setState({ status: 'signed_in', identity: saved.identity, isRemembered: true });
    },

    /** 로그인한다. 이미 하고 있으면 앞의 것을 그만둔다 */
    async signIn(): Promise<void> {
      if (state.status === 'signed_in') return;
      signingIn?.abort();
      const mine = (signingIn = new AbortController());
      setState({ status: 'signing_in' });
      try {
        const value = SignedIn.parse(await provider.signIn(mine.signal));
        if (signingIn !== mine) throw await abandon(value);
        signingIn = null;
        await enter(value);
      } catch (error) {
        if (signingIn === mine) {
          signingIn = null;
          setState({ status: 'signed_out', reason: 'none' });
        }
        if (mine.signal.aborted) throw new AuthError('cancelled', '로그인을 그만두었습니다', { cause: error });
        throw error instanceof AuthError ? error : new AuthError('failed', '로그인하지 못했습니다', { cause: error });
      }
    },
    cancelSignIn(): void {
      if (!signingIn) return;
      signingIn.abort();
      signingIn = null;
      setState({ status: 'signed_out', reason: 'none' });
    },

    canUpdateProfile: provider.updateProfile !== undefined,
    /** 이름과 이메일을 고친다. 로그인은 그대로 이어진다 */
    async updateProfile(change: ProfileChange): Promise<void> {
      if (!current) throw new AuthError('expired', '로그인이 필요합니다');
      if (!provider.updateProfile) throw new AuthError('failed', '여기서는 고칠 수 없습니다');
      const from = current;
      const identity = Identity.parse(await provider.updateProfile(from, change));
      // 토큰을 새로 받는 중이면 끝난 뒤에 넣는다. 먼저 넣으면 새 토큰이 버려진다
      while (refreshing) await refreshing.catch(() => undefined);
      if (current?.identity.userId !== from.identity.userId) throw new AuthError('cancelled', '그사이 로그아웃했습니다');
      await enter({ identity: { ...identity, userId: from.identity.userId }, tokens: current.tokens });
    },

    /** 이 컴퓨터에서 먼저 지우고, 서버에는 그다음에 알린다. 닿지 않아도 로그아웃은 된다 */
    async signOut(): Promise<void> {
      const leaving = current;
      await leave('none');
      if (leaving) await provider.signOut?.(leaving).catch(() => undefined);
    },

    /** 서버에 보낼 토큰. 기한이 가까우면 새로 받아서 준다 */
    async getAccessToken(): Promise<string> {
      if (!current) throw new AuthError('expired', '로그인이 필요합니다');
      const { access, expiresAt } = current.tokens;
      const at = now();
      if (expiresAt === null || at < expiresAt - refreshAheadMs) return access;
      try {
        return (await (refreshing ?? refresh(current))).tokens.access;
      } catch (error) {
        // 미리 받으려다 닿지 않은 것이면 남은 동안은 쓰던 것을 쓴다
        if (current && at < expiresAt && error instanceof AuthError && error.code === 'offline') return access;
        throw error;
      }
    },
  };
}
export type AuthSession = ReturnType<typeof createAuthSession>;
