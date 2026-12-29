import type { ThreadId } from 'contracts';
import { ObservableValue } from '../../../../base/common/observable';

/** 오른쪽 칸에서 크게 보고 있는 묶음. 없으면 모두 보인다 */
export const focusedThread = new ObservableValue<ThreadId | null>(null);
