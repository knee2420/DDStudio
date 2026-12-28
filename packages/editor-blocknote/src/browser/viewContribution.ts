import type { ComponentType, HTMLAttributes, ReactNode } from 'react';
import type { Contribution, DocumentEditor } from '../common/DocumentEditor';

export interface EditorUiProps {
  editor: DocumentEditor;
}

/** 기능이 본문 밖의 화면에 더하는 것: 요소에 붙일 속성과, 그 안의 맨 위에 놓을 것 */
export interface ViewDecoration {
  /** 달라졌을 때만 다시 그리게 식별할 값. 없으면 비어 있지 않을 때마다 다시 그린다 */
  key?: string;
  attributes: HTMLAttributes<HTMLElement> & { [name: `data-${string}`]: string };
  widget?: ReactNode;
}

/**
 * 기능 하나가 화면에 더하는 것. contrib 폴더마다 `browser/contribution.ts`에 하나씩 둔다. 등록하는 곳은 editor.all.browser.ts다.
 * 블록을 common과 같은 이름으로 넣으면 그 화면으로 바뀐다.
 */
export interface ViewContribution extends Contribution {
  /** 본문과 함께 띄우는 화면: 글자 목록, 떠 있는 카드 */
  ui?: ComponentType<EditorUiProps>;
  /** 본문 밖의 화면(속성, 옆 목차)을 꾸민다. 본문은 확장의 decorations가 꾸민다 */
  decorateView?: (editor: DocumentEditor, view: string) => ViewDecoration | null;
  /** 웹 주소만 받는 블록에 주소를 넣는 법. 블록 종류마다 적는다. 없는 블록은 BlockNote의 파일 창을 쓴다 */
  onAddress?: Record<string, (editor: DocumentEditor, blockId: string, address: string) => void>;
}

/** 켜 둔 기능의 화면 쪽 묶음 */
export const viewContributionsOf = (editor: DocumentEditor): readonly ViewContribution[] => editor.contributions;
