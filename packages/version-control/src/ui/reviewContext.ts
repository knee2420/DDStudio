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
  layout: 'split' | 'unified';
  readOnly: boolean;
  renderMarkdown?: (markdown: string) => ReactNode;
}

export const ReviewContext = createContext<ReviewContextValue | null>(null);
export const useReview = (): ReviewContextValue => use(ReviewContext)!;
