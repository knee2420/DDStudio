import { z } from 'zod';

/** 누구의 권한인가. 로그인 쪽이 아는 것 가운데 판정에 드는 것만 */
export interface Subject {
  user: string;
  /** 개인으로 쓰면 null */
  team: string | null;
}
export const isSameSubject = (a: Subject, b: Subject) => a.user === b.user && a.team === b.team;

/** 팀 규칙. 막거나 줄이기만 한다. 요금제에 없는 것을 열 방법은 없다 */
export const Policy = z.strictObject({
  /** 막을 이름표. 그 아래도 함께 막힌다 */
  deny: z.array(z.string()).default([]),
  limits: z.record(z.string(), z.number().int().nonnegative()).default({}),
});
export type Policy = z.infer<typeof Policy>;

/** 이 사람에게 준 것 */
export const Grant = z.object({
  subject: z.object({ user: z.string(), team: z.string().nullable() }),
  plan: z.string(),
  policies: z.array(Policy).default([]),
  issuedAt: z.number(),
  /** 이때까지는 다시 묻지 않아도 믿는다. null은 기한 없음 */
  validUntil: z.number().nullable(),
});
export type Grant = z.infer<typeof Grant>;

export interface IssuedGrant {
  grant: Grant;
  /** 인터넷 없이 다시 켰을 때 내밀 증서. 확인할 수 있는 것만 준다 */
  receipt?: string;
}

/** 요금제를 어디서 알아 오는가. 방식을 늘릴 때는 이것 하나를 새로 만든다 */
export interface EntitlementProvider {
  readonly id: string;
  load(subject: Subject, signal: AbortSignal): Promise<IssuedGrant>;
  /** 간직해 둔 증서가 진짜인지 보고 되살린다. 가짜면 던진다 */
  restore?(receipt: string): Promise<Grant>;
  /** 등급이 바뀌었다는 소식 */
  onDidChange?(listener: () => void): () => void;
}

/** 증서를 간직하는 곳. 앱이 넣어 준다 */
export interface ReceiptStore {
  read(): Promise<string | null>;
  write(receipt: string): Promise<void>;
  clear(): Promise<void>;
}
