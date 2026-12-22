import type { AnyExtension } from '@tiptap/core';
import type { MenuItem } from './menuItem';

/**
 * 기능 하나가 편집기에 더하는 것. contrib 폴더마다 `common/contribution.ts`에 하나씩 둔다.
 * 화면 편집기와 화면 없는 편집기(에이전트)가 같은 묶음을 쓴다. 등록하는 곳은 editor.all.ts다.
 */
export interface Contribution {
  /** contrib 폴더 이름 */
  name: string;
  /** 노드와 서식, 저장 표기, 명령, 단축키 */
  extensions: AnyExtension[];
  /** / 메뉴, 블록 메뉴, 선택 메뉴에 나오는 항목 */
  menuItems?: MenuItem[];
}
