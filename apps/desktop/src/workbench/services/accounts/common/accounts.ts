import { defineCommand } from '../../../../platform/commands/common/commands';

/** 설정의 「계정」 쪽을 연다 */
export const ShowPlans = defineCommand('account.showPlans');
/** 개발용 계정을 적으면 그 계정으로 들어간다 */
export const SignInAccount = defineCommand<{ devAccount: string | null } | undefined>('account.signIn');
export const SignOutAccount = defineCommand('account.signOut');
