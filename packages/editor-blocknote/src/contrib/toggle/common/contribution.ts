import { createToggleListItemBlockSpec } from '@blocknote/core';
import type { Contribution } from '../../../common/DocumentEditor';
import { readToggle, StoredToggle, writeToggle } from './Toggle';

/** 토글. 블록과 화면, 메뉴 항목은 BlockNote의 것이고 저장 표기만 더한다 */
export const toggle: Contribution = {
  name: 'toggle',
  blocks: { toggleListItem: createToggleListItemBlockSpec() },
  storage: [StoredToggle],
  storageRules: { read: { toggle: readToggle }, write: { toggleListItem: writeToggle } },
};
