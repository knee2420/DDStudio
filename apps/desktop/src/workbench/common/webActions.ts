import type { ComponentType } from 'react';

export interface ShownPage {
  url: string;
  title: string;
  /** 지금 보이는 그대로. 로그인한 페이지도. `text`는 화면에 보이는 글 전체 */
  read(): Promise<{ html: string; text: string }>;
}
/** 웹 칸의 머리에 기능이 더하는 단추. 대화에 붙이기, 서재에 담기 같은 것 */
export interface WebAction {
  id: string;
  order: number;
  component: ComponentType<{ page: ShownPage }>;
}
const actions: WebAction[] = [];
export const registerWebAction = (action: WebAction): void => void actions.push(action);
export const getWebActions = (): readonly WebAction[] => actions.toSorted((a, b) => a.order - b.order);
