import { AuthError } from '../../contract/errors';
import type { Identity, ProfileChange } from '../../contract/identity';
import type { AuthProvider, SignedIn } from '../../contract/provider';

export interface LocalOptions {
  /** 누구로 들어갈지 고른다 */
  pick: (signal: AbortSignal) => Identity | Promise<Identity>;
  /** 고친 사람을 간직한다. 다음에 `pick`이 이것을 돌려주면 이어진다 */
  save?: (identity: Identity) => void | Promise<void>;
  /** 토큰의 기한 */
  lifeMs?: number;
  now?: () => number;
}

/** 서버 없이 도는 가짜 로그인. 개발과 시험에만 쓴다 */
export function createLocalProvider({ pick, save, lifeMs = 60 * 60_000, now = Date.now }: LocalOptions) {
  let issued = 0;
  const valid = new Set<string>();
  const issue = (identity: Identity): SignedIn => {
    issued += 1;
    const refresh = `local-refresh-${issued}`;
    valid.add(refresh);
    return { identity, tokens: { access: `local-access-${issued}`, refresh, expiresAt: now() + lifeMs } };
  };
  const control = {
    isOnline: true,
    /** 서버에서 로그인을 끊은 것처럼 한다 */
    revokeAll: () => valid.clear(),
    issued: () => issued,
  };
  const reach = () => {
    if (!control.isOnline) throw new AuthError('offline', '로그인 서버에 닿지 않습니다');
  };
  const provider: AuthProvider = {
    id: 'local',
    async signIn(signal) {
      reach();
      const identity = await pick(signal);
      if (signal.aborted) throw new AuthError('cancelled', '로그인을 그만두었습니다');
      return issue(identity);
    },
    async refresh({ identity, tokens }) {
      reach();
      // 한 번 쓴 것은 다시 쓸 수 없다. 진짜 서버도 이렇게 돌려쓴다
      if (tokens.refresh === null || !valid.delete(tokens.refresh)) throw new AuthError('expired', '다시 로그인해야 합니다');
      return issue(identity);
    },
    async updateProfile({ identity }, change: ProfileChange) {
      reach();
      const next = { ...identity, ...change };
      await save?.(next);
      return next;
    },
    async signOut({ tokens }) {
      reach();
      if (tokens.refresh !== null) valid.delete(tokens.refresh);
    },
  };
  return { ...provider, control };
}
