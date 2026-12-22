import { FindAndReplace } from '@tiptap/extension-find-and-replace';

/** 찾기와 바꾸기. 색은 findReplacePanel.css에서 입힌다 */
export const FindReplace = FindAndReplace.configure({ injectCSS: false, searchDebounceMs: 0 });
