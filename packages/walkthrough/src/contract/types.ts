export interface TourStep {
  id: string;
  /** 짚을 것의 CSS 선택자. 비우면 화면 가운데 */
  target?: string;
  title: string;
  body: string;
  /** `click`이면 짚은 것을 눌러야 넘어간다 */
  advance?: 'next' | 'click';
  /** 보이기 전에 할 일 */
  before?(): void | Promise<void>;
}
export interface Tour {
  id: string;
  title: string;
  steps: readonly TourStep[];
}
export type TourEnd = 'finished' | 'skipped';
