import { createContext, use, type ReactNode } from 'react';
import type { ReviewSession, ReviewState } from '../review/reviewSession';
import type { FileReview } from '../contract/types';
import type { Translate } from './messages';

export interface ReviewContextValue {
  session: ReviewSession;
  state: ReviewState;
  review: FileReview;
  /** 지금 보고 있는 변경 */
  current: string | null;
  setCurrent(changeId: string): void;
  t: Translate;
  theme: 'light' | 'dark';
  /** split은 앞뒤를 나란히, unified는 하나로 합쳐 보인다 */
  layout: 'split' | 'unified';
  readOnly: boolean;
  /** 있으면 수락·거절 대신 되돌리기만 있다. 누르면 바로 반영한다 */
  revert?: (changeIds: readonly string[] | 'all') => void;
  /** 끼운 화면이 변경 옆에 놓을 단추와 그 폭. 보기만 할 때는 action이 없다 */
  action?: (changeId: string) => ReactNode;
  actionWidth: number;
  /** 끼운 화면에 자리가 없는 변경을 알린다. 화면 위에 카드로 나온다 */
  setMissing(changeIds: readonly string[]): void;
}

export const ReviewContext = createContext<ReviewContextValue | null>(null);
/** 끼운 화면이 지금 보는 변경, 놓는 방식, 단추를 받아 쓴다 */
export const useReview = (): ReviewContextValue => use(ReviewContext)!;
