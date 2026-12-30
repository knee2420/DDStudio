import type { Identity } from 'auth';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import type { IObservable } from '../../../base/common/observable';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

// 우리 제품의 로그인. 에이전트의 계정(ACP, API 키)은 platform/agentBackends가 맡는다

export const AuthInfo = z.object({
  status: z.enum(['signed_out', 'signing_in', 'signed_in']),
  /** 저절로 풀렸는지 */
  expired: z.boolean(),
  /** 간직하고 있는 계정 정보. 토큰은 화면에 보내지 않는다 */
  person: z.object({ userId: z.string(), name: z.string(), email: z.string().nullable(), team: z.string().nullable(), role: z.string().nullable() }).nullable(),
  /** 이름과 이메일을 여기서 고칠 수 있는지 */
  canEdit: z.boolean(),
  /** false면 앱을 껐다 켤 때 다시 로그인한다 */
  isRemembered: z.boolean(),
  /** 로그인할 길이 있는지. 서버를 정하지 않은 빌드에서는 없다 */
  available: z.boolean(),
  /** 개발용 계정. 설치한 앱에서는 비어 있다 */
  devAccounts: z.array(z.object({ id: z.string(), label: z.string() })),
});
export type AuthInfo = z.infer<typeof AuthInfo>;
const State = { info: AuthInfo };
export const GetAuth = defineRequest('workbench.auth.get', {}, State);
/** devAccount는 개발용 계정을 고를 때만 적는다 */
export const SignIn = defineRequest('workbench.auth.signIn', { devAccount: z.string().nullable().default(null) }, State);
export const CancelSignIn = defineRequest('workbench.auth.cancelSignIn', {}, State);
export const SignOut = defineRequest('workbench.auth.signOut', {}, State);
export const Profile = z.object({
  name: z.string().trim().min(1, '이름을 적어 주세요').max(60, '이름은 60자까지입니다'),
  /** 비우면 null */
  email: z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value), z.email('이메일 주소의 모양이 아닙니다').nullable()),
});
export type Profile = z.infer<typeof Profile>;
export const UpdateProfile = defineRequest('workbench.auth.updateProfile', { profile: Profile }, State);
export const AuthChanged = defineNotice('workbench.auth.changed', State);

export const IAuthService = createServiceIdentifier<IAuthService>('authService');
export interface IAuthService {
  readonly info: IObservable<AuthInfo>;
  signIn(devAccount?: string): Promise<void>;
  cancelSignIn(): Promise<void>;
  signOut(): Promise<void>;
  updateProfile(profile: Profile): Promise<void>;
}

export const IAuthHostService = createServiceIdentifier<IAuthHostService>('authHostService');
export interface IAuthHostService {
  readonly onDidChange: Event<void>;
  /** 지난번 로그인을 되살릴 때까지 */
  readonly ready: Promise<void>;
  current(): { identity: Identity | null };
}
