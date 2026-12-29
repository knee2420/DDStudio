import './accountPage.css';
import { registerAction } from '../../../../platform/actions/common/actions';
import { IAuthService } from '../../../../platform/auth/common/auth';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { OpenSettings, registerSettingPage } from '../../../common/settingPages';
import { ShowPlans, SignInAccount, SignOutAccount } from '../../../services/accounts/common/accounts';
import { AccountPage } from './accountPage';

const PAGE = 'account';
registerSettingPage({ id: PAGE, title: '계정', order: 5, component: AccountPage });
registerAction(ShowPlans, { title: '계정과 요금제', icon: 'account' }, (accessor) => accessor.get(ICommandService).run(OpenSettings, { page: PAGE }));
registerAction(SignInAccount, { title: '로그인', palette: false }, (accessor, input) => accessor.get(IAuthService).signIn(input?.devAccount ?? undefined));
registerAction(SignOutAccount, { title: '로그아웃' }, (accessor) => accessor.get(IAuthService).signOut());
