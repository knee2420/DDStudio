import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { FootnoteCommands, footnoteConfig, footnoteReference, footnoteRules, StoredFootnote, StoredFootnoteReference } from './Footnote';

/** 각주 */
export const footnote: Contribution = {
  name: 'footnote',
  syntax: [
    {
      name: 'footnote',
      title: '각주 내용',
      kind: 'block',
      block: { title: '각주' },
      summary: '본문 각주 번호([^2])에 대응되는 설명 블록입니다.',
      example: '본문[^2]\n\n[^2]: 출처',
      capabilities: [
        { menu: 'selection', label: '인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '각주 본문에 왕복 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기', status: 'saved', note: '각주 내부의 이어지는 문단(4칸 들여쓰기)으로 저장' },
        { menu: 'block', label: '복제 · 삭제 · 형광펜 · 마커 달기', status: 'saved', note: '각주 블록 단위 조작 반영' },
      ],
    },
    { name: 'footnoteReference', title: '각주 번호', kind: 'inline', summary: '문장 안에 넣는 각주 위첨자 번호입니다.', example: '본문[^2]\n\n[^2]: 출처' },
  ],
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
