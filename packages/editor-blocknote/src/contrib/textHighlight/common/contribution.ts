import type { Contribution } from '../../../common/DocumentEditor';
import { StoredTextHighlight, textHighlightStyle, toggleTextHighlight } from './TextHighlight';

/** 형광펜 */
export const textHighlight: Contribution = {
  name: 'textHighlight',
  syntax: [
    { name: 'textHighlight', title: '형광펜', kind: 'style', example: '==글자==' },
  ],
  styles: { textHighlight: textHighlightStyle },
  storage: [StoredTextHighlight],
  menuItems: [{ id: 'textHighlight', group: 'action', label: 'inline.textHighlight', icon: 'highlighter', keywords: ['highlight', '강조', '형광펜'], run: toggleTextHighlight, onText: true, onBlock: true }],
};
