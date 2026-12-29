import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { FootnoteCommands, footnoteConfig, footnoteReference, footnoteRules, StoredFootnote, StoredFootnoteReference } from './Footnote';

/** 각주 */
export const footnote: Contribution = {
  name: 'footnote',
  blocks: { footnote: blockWithoutView(footnoteConfig, footnoteRules) },
  inlineContents: { footnoteReference },
  extensions: [tiptapExtension(FootnoteCommands)],
  storage: [StoredFootnote, StoredFootnoteReference],
  storageRules: {
    read: { footnote: ({ attrs, content }, to) => [{ type: 'footnote', props: attrs, ...to.body(content) }] },
    write: { footnote: (block, to) => ({ type: 'footnote', attrs: block.props, content: to.body(block) }) },
  },
  menuItems: [
    {
      id: 'footnote',
      group: 'inline',
      label: 'block.footnote',
      icon: '¹',
      keywords: ['footnote'],
      run: (editor) => {
        if (!editor.commands.addFootnote() || typeof requestAnimationFrame !== 'function') return;
        requestAnimationFrame(() => {
          const dom = editor.view.domAtPos(editor.state.selection.from).node;
          (dom instanceof Element ? dom : dom.parentElement)?.closest('.dd-footnote')?.scrollIntoView({ block: 'nearest' });
          editor.focus();
        });
      },
    },
  ],
};
