import { AuthError, createAuthSession, type AuthProvider, type Identity } from 'auth';
import { createLocalProvider } from 'auth/providers/local';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { IEnvironmentService } from '../../environment/common/environment';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { ISecretStorage } from '../../secrets/common/secrets';
import { AuthChanged, CancelSignIn, GetAuth, IAuthHostService, Profile, SignIn, SignOut, UpdateProfile, type AuthInfo } from '../common/auth';
import { devAccounts } from './devAccounts';

const SECRET = 'account.session';
/** 개발용 계정에서 고친 이름과 이메일. 서버가 없어서 여기에 간직한다 */
const devProfile = (userId: string) => `account.profile.${userId}`;
const unavailable = (): never => {
  throw new AuthError('failed', '아직 로그인 서버가 없습니다');
};
/** 서버를 정하지 않은 빌드 */
const noProvider: AuthProvider = { id: 'none', signIn: async () => unavailable(), refresh: async () => unavailable() };

/** 로그인의 주인. 토큰은 잠가서 보관하고 화면에는 누구인지만 알린다 */
class AuthHostService extends Disposable implements IAuthHostService {
  private readonly changed = this.register(new Emitter<void>());
  readonly onDidChange = this.changed.event;
  readonly ready: Promise<void>;
  private picked: Identity | null = null;
  private readonly session;

  constructor(channel: IWindowChannel, private readonly secrets: ISecretStorage, private readonly environment: IEnvironmentService) {
    super();
    const provider = environment.isDevelopment
      ? createLocalProvider({
          pick: () => (this.picked ? this.withEdits(this.picked) : unavailable()),
          save: ({ userId, name, email }) => secrets.set(devProfile(userId), JSON.stringify({ name, email })),
        })
      : noProvider;
    this.session = createAuthSession({ provider, store: { read: () => secrets.get(SECRET), write: async (value) => secrets.set(SECRET, value), clear: () => secrets.delete(SECRET) } });
    this.register(toDisposable(this.session.subscribe(() => {
      this.changed.fire();
      channel.notify(AuthChanged, { info: this.describe() });
    })));
    this.ready = this.start();
    this.register(channel.handle(GetAuth, async () => {
      await this.ready;
      return { info: this.describe() };
    }));
    this.register(channel.handle(SignIn, async ({ devAccount }) => {
      await this.signIn(devAccount);
      return { info: this.describe() };
    }));
    this.register(channel.handle(CancelSignIn, () => {
      this.session.cancelSignIn();
      return { info: this.describe() };
    }));
    this.register(channel.handle(SignOut, async () => {
      await this.session.signOut();
      return { info: this.describe() };
    }));
    this.register(channel.handle(UpdateProfile, async ({ profile }) => {
      try {
        await this.session.updateProfile(profile);
      } catch (error) {
        throw error instanceof AuthError ? new AppError(error.code === 'expired' ? 'needs_sign_in' : 'io_error', error.message, { cause: error }) : error;
      }
      return { info: this.describe() };
    }));
  }

  current(): { identity: Identity | null } {
    const state = this.session.getState();
    return { identity: state.status === 'signed_in' ? state.identity : null };
  }

  private async start(): Promise<void> {
    await this.session.restore();
    const { devPlan } = this.environment;
    // 들어가지 못해도 앱은 켜진다. 로그인하지 않은 것으로 시작한다
    if (devPlan !== null && this.current().identity === null) await this.signIn(devPlan).catch(onUnexpectedError);
  }
  private async signIn(devAccount: string | null): Promise<void> {
    this.picked = devAccounts.find(({ id }) => id === devAccount)?.identity ?? null;
    try {
      await this.session.signIn();
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      throw new AppError(error.code === 'cancelled' ? 'cancelled' : 'io_error', error.message, { cause: error });
    }
  }
  private async withEdits(identity: Identity): Promise<Identity> {
    const text = await this.secrets.get(devProfile(identity.userId)).catch(() => null);
    if (text === null) return identity;
    try {
      return { ...identity, ...Profile.parse(JSON.parse(text)) };
    } catch {
      // 알아볼 수 없으면 처음의 것을 쓴다
      return identity;
    }
  }
  private describe(): AuthInfo {
    const state = this.session.getState();
    const identity = state.status === 'signed_in' ? state.identity : null;
    const { isDevelopment } = this.environment;
    return {
      status: state.status,
      expired: state.status === 'signed_out' && state.reason === 'expired',
      person: identity && { userId: identity.userId, name: identity.name, email: identity.email, team: identity.team?.name ?? null, role: identity.role },
      canEdit: identity !== null && this.session.canUpdateProfile,
      isRemembered: state.status === 'signed_in' && state.isRemembered,
      available: isDevelopment,
      devAccounts: isDevelopment ? devAccounts.map(({ id, label }) => ({ id, label })) : [],
    };
  }
}
registerSingleton(IAuthHostService, AuthHostService, [IWindowChannel, ISecretStorage, IEnvironmentService]);
