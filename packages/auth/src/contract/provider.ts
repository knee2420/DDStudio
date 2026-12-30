import { z } from 'zod';
import { Identity, type ProfileChange } from './identity';

export const Tokens = z.object({
  access: z.string().min(1),
  /** 없으면 기한이 지난 뒤 다시 로그인한다 */
  refresh: z.string().nullable(),
  /** 1970년부터의 밀리초. null이면 서버가 알려 주지 않았다 */
  expiresAt: z.number().nullable(),
});
export type Tokens = z.infer<typeof Tokens>;

export const SignedIn = z.object({ identity: Identity, tokens: Tokens });
export type SignedIn = z.infer<typeof SignedIn>;

/** 로그인하는 방식 하나. 실패는 AuthError로 던진다 */
export interface AuthProvider {
  readonly id: string;
  signIn(signal: AbortSignal): Promise<SignedIn>;
  /** 새 토큰을 받는다. 되살릴 수 없으면 `expired`, 닿지 않으면 `offline` */
  refresh(current: SignedIn): Promise<SignedIn>;
  /** 고친 뒤의 모습을 돌려준다. 없으면 이 방식에서는 고칠 수 없다 */
  updateProfile?(current: SignedIn, change: ProfileChange): Promise<Identity>;
  /** 서버에서도 토큰을 못 쓰게 한다 */
  signOut?(current: SignedIn): Promise<void>;
}
