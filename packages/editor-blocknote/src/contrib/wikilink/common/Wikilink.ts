import { createExtension, createInlineContentSpec } from '@blocknote/core';
import { Node } from '@tiptap/core';
import { linkText, parseTypedLink } from '../../../common/documentLink';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';
import { openOnClick } from '../../../common/openOnClick';

/** `[[문서#제목|보일 글자]]`를 치면 링크가 된다. 입력할 때만 쓰는 줄임말이고, 저장은 아래의 표기로 한다 */
const wikilinkInput = createExtension({
  key: 'wikilinkInput',
  inputRules: [
    {
      find: /(?<!!)\[\[([^[\]\n]+)\]\]$/,
      replace: ({ match }) => {
        const { target, heading, label } = parseTypedLink(match[1]);
        return [{ type: 'wikilink', props: { target, heading: heading ?? '', label: label ?? '' } }];
      },
    },
  ],
});

/** 문서 링크 */
export const wikilinkContent = createInlineContentSpec(
  { type: 'wikilink', propSchema: { target: { default: '' }, heading: { default: '' }, label: { default: '' } }, content: 'none' } as const,
  {
    render: ({ props }) => {
      const dom = document.createElement('a');
      dom.className = 'dd-wikilink';
      dom.dataset.wikilink = '';
      Object.assign(dom.dataset, Object.fromEntries(Object.entries(props).filter(([, value]) => value)));
      dom.textContent = linkText(props);
      return { dom };
    },
  },
  [wikilinkInput, openOnClick('wikilink', ({ openDocument }, { target, heading }) => openDocument && (() => openDocument({ target, heading: heading || null })))],
);

/** `[wikilink target="문서" heading="제목" label="보일 글자"]` */
export const StoredWikilink = Node.create({ name: 'wikilink', ...inlineAtom('wikilink', 'wikilink', ['target', 'heading', 'label']) });
