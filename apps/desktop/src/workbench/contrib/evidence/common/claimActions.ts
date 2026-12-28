import type { Claim } from 'contracts';

/** 주장 하나에 다른 기능이 더하는 단추. 근거 화면은 누가 더했는지 모른다 */
export interface ClaimAction {
  /** command의 이름 */
  id: string;
  label: string;
  input: (claim: Claim) => unknown;
}
const actions: ClaimAction[] = [];
export const registerClaimAction = (action: ClaimAction): void => void actions.push(action);
export const getClaimActions = (): readonly ClaimAction[] => actions;
