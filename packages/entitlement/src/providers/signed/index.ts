import { importJWK, jwtVerify, type JWK } from 'jose';
import { Grant, type EntitlementProvider, type Subject } from '../../contract/provider';

export interface SignedOptions {
  /** 서버에 물어 서명된 증서(JWT)를 받아 온다. 로그인 토큰을 싣는 일은 앱이 한다 */
  fetchReceipt: (subject: Subject, signal: AbortSignal) => Promise<string>;
  /** 서버의 공개 키. 앱에 넣어 둔다 */
  publicKey: JWK;
  issuer: string;
  /** 이 앱에 준 증서인지 */
  audience: string;
}

const ALGORITHM = 'EdDSA';

/** 서버가 서명한 증서를 확인한다. 고친 것, 남의 것, 다른 앱의 것은 던진다 */
export function createSignedProvider({ fetchReceipt, publicKey, issuer, audience }: SignedOptions): EntitlementProvider {
  let key: ReturnType<typeof importJWK> | undefined;
  async function verify(receipt: string): Promise<Grant> {
    const { payload } = await jwtVerify(receipt, await (key ??= importJWK(publicKey, ALGORITHM)), {
      issuer,
      audience,
      algorithms: [ALGORITHM],
      requiredClaims: ['sub', 'iat', 'exp'],
      // 기한과 봐주는 시간은 core가 본다. 여기서는 서명과 주인만 본다
      currentDate: new Date(0),
      clockTolerance: Number.MAX_SAFE_INTEGER,
    });
    return Grant.parse({
      subject: { user: payload.sub, team: payload['team'] ?? null },
      plan: payload['plan'],
      policies: payload['policies'],
      issuedAt: payload.iat! * 1000,
      validUntil: payload.exp! * 1000,
    });
  }
  return {
    id: 'signed',
    async load(subject, signal) {
      const receipt = await fetchReceipt(subject, signal);
      return { grant: await verify(receipt), receipt };
    },
    restore: verify,
  };
}
