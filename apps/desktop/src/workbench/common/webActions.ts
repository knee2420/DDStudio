import type { ComponentType } from 'react';

/** 사람이 화면에서 짚은 자리 */
export interface PickedRegion {
  selector: string;
  text: string;
  html: string;
  styles: Record<string, string>;
  /** 보던 폭 */
  width: number;
  /** 그 자리의 png. 찍지 못했으면 null */
  image: Uint8Array<ArrayBuffer> | null;
}
export interface ShownPage {
  url: string;
  title: string;
  /** 지금 보이는 그대로. 로그인한 페이지도. `text`는 화면에 보이는 글 전체 */
  read(): Promise<{ html: string; text: string }>;
  /** 누르거나 끌어서 자리를 고르게 한다. 그만두면 null */
  pick(): Promise<PickedRegion | null>;
  cancelPick(): void;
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
