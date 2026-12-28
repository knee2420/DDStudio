import { AuthError, type AuthErrorCode } from '../contract/errors';
import type { AuthProvider } from '../contract/provider';

/** 시험할 방식 하나와, 그 서버를 흔드는 손잡이 */
export interface ProviderUnderTest {
  provider: AuthProvider;
  /** 로그인 화면에서 할 일을 정한다 */
  answer(what: 'approve' | 'ignore'): void;
  setOnline(isOnline: boolean): void | Promise<void>;
  /** 서버가 이 사람의 로그인을 끊는다 */
  revokeAll(): void;
}
export interface ProviderCase {
  title: string;
  /** 어긋나면 던진다 */
  run(subject: ProviderUnderTest): Promise<void>;
}

const must = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
async function mustFail(work: Promise<unknown>, code: AuthErrorCode): Promise<void> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  must(error instanceof AuthError && error.code === code, `${code}로 실패해야 하는데: ${error instanceof AuthError ? error.code : String(error)}`);
}
const signIn = ({ provider, answer }: ProviderUnderTest) => (answer('approve'), provider.signIn(new AbortController().signal));

/** 로그인 방식이라면 모두 지켜야 하는 것 */
export const providerCases: readonly ProviderCase[] = [
  {
    title: '들어가면 누구인지와 토큰을 준다',
    async run(subject) {
      const { identity, tokens } = await signIn(subject);
      must(identity.userId !== '' && tokens.access !== '', '비어 있다');
      must(tokens.expiresAt === null || tokens.expiresAt > 1e12, '기한이 밀리초가 아니다');
    },
  },
  {
    title: '새로 받으면 토큰은 바뀌고 사람은 그대로다',
    async run(subject) {
      const before = await signIn(subject);
      const after = await subject.provider.refresh(before);
      must(after.tokens.access !== before.tokens.access, '토큰이 그대로다');
      must(after.identity.userId === before.identity.userId, '사람이 바뀌었다');
      await subject.provider.refresh(after);
    },
  },
  {
    title: '서버가 끊었으면 expired',
    async run(subject) {
      const current = await signIn(subject);
      subject.revokeAll();
      await mustFail(subject.provider.refresh(current), 'expired');
    },
  },
  {
    title: '닿지 않으면 offline',
    async run(subject) {
      const current = await signIn(subject);
      await subject.setOnline(false);
      await mustFail(subject.provider.refresh(current), 'offline');
    },
  },
  {
    title: '나가면 그 토큰은 못 쓴다',
    async run(subject) {
      const current = await signIn(subject);
      await subject.provider.signOut?.(current);
      await mustFail(subject.provider.refresh(current), 'expired');
    },
  },
  {
    title: '기다리다 그만두면 cancelled',
    async run(subject) {
      subject.answer('ignore');
      const abort = new AbortController();
      const waiting = subject.provider.signIn(abort.signal);
      setTimeout(() => abort.abort(), 50);
      await mustFail(waiting, 'cancelled');
    },
  },
];
