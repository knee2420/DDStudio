/** 막힌 까닭. 화면의 글은 앱이 이것을 보고 정한다 */
export type Denial =
  /** 이 요금제에 없다. needs는 이것이 되는 가장 낮은 요금제 */
  | { code: 'plan.required'; name: string; needs: string | null }
  /** 개수를 다 썼다. 이미 있는 것은 그대로 두고 더하는 것만 막는다 */
  | { code: 'limit.reached'; name: string; needs: string | null; used: number; max: number }
  /** 팀이 막았다. 요금제를 올려도 풀리지 않는다 */
  | { code: 'policy.denied'; name: string }
  /** 목록에 없는 이름이다. 코드나 요금표의 실수 */
  | { code: 'name.unknown'; name: string };

export type Decision = { allowed: true } | { allowed: false; denial: Denial };
export const ALLOWED: Decision = { allowed: true };
export const deny = (denial: Denial): Decision => ({ allowed: false, denial });
