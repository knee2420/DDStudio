import type { AnyExtension } from '@tiptap/core';
import type { MenuItem } from '../common/menuItem';
import type { EditorServices } from '../common/services';

/** 기능 하나가 화면에 더하는 것. contrib 폴더마다 `browser/contribution.ts`에 하나씩 둔다. 등록하는 곳은 editor.all.browser.ts다 */
export interface ViewContribution {
  /** contrib 폴더 이름 */
  name: string;
  /** common 확장과 이름이 같으면 그 확장을 대신하고, 다르면 더한다. 아래 재료가 필요하면 함수로 적는다 */
  extensions: AnyExtension[] | ((context: ViewContext) => AnyExtension[]);
  /** 화면이 있어야 할 수 있는 메뉴 항목 */
  menuItems?: MenuItem[];
}

export interface ViewContext {
  services: EditorServices;
  /** 모든 기능의 메뉴 항목 */
  menuItems: MenuItem[];
  /** 문서 안에 넣은 문서면 true */
  nested: boolean;
}
