import { onUnexpectedError } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { ObservableValue } from '../../../base/common/observable';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IWorkbenchChannel } from '../../ipc/common/channels';
import type { IContractChannel } from '../../ipc/common/ipc';
import { AuthChanged, CancelSignIn, GetAuth, IAuthService, SignIn, SignOut, UpdateProfile, type AuthInfo, type Profile } from '../common/auth';

class AuthService extends Disposable implements IAuthService {
  readonly info = new ObservableValue<AuthInfo>({ status: 'signed_out', expired: false, person: null, canEdit: false, isRemembered: false, available: false, devAccounts: [] });

  constructor(private readonly channel: IContractChannel) {
    super();
    this.register(channel.on(AuthChanged, ({ info }) => this.info.set(info)));
    void channel.call(GetAuth, {}).then(({ info }) => this.info.set(info), onUnexpectedError);
  }
  async signIn(devAccount?: string): Promise<void> {
    await this.channel.call(SignIn, { devAccount: devAccount ?? null });
  }
  async cancelSignIn(): Promise<void> {
    await this.channel.call(CancelSignIn, {});
  }
  async signOut(): Promise<void> {
    await this.channel.call(SignOut, {});
  }
  async updateProfile(profile: Profile): Promise<void> {
    await this.channel.call(UpdateProfile, { profile });
  }
}
registerSingleton(IAuthService, AuthService, [IWorkbenchChannel]);
