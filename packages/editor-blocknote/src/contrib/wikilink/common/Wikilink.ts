import { createExtension, createInlineContentSpec } from '@blocknote/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Extension, Node } from '@tiptap/core';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { linkText, parseTypedLink, readTypedLink, writeTypedLink } from '../../../common/documentLink';
import { isImageFile } from '../../../common/fileKind';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';
import { openOnClick } from '../../../common/openOnClick';

/** `[[문서#제목|보일 글자]]`를 치면 링크가 된다. 새로 만든 것은 아래의 표기로 저장한다 */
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

/** 없는 문서로 가는 링크를 흐리게 */
const missingKey = new PluginKey('missingLinks');
const missingLinks = createExtension(({ editor }) => ({
  key: 'missingLinks',
  prosemirrorPlugins: [
    new Plugin({
      key: missingKey,
      state: { init: () => 0, apply: (tr, count: number) => (tr.getMeta(missingKey) ? count + 1 : count) },
      props: {
        decorations: ({ doc }) => {
          const { isMissing } = (editor as DocumentEditor).services;
          if (!isMissing) return null;
          const missing: Decoration[] = [];
          doc.descendants((node, at) => {
            if (node.type.name === 'wikilink' && node.attrs.target && isMissing(node.attrs.target)) missing.push(Decoration.inline(at, at + node.nodeSize, { class: 'dd-missing' }));
          });
          return DecorationSet.create(doc, missing);
        },
      },
      view: (view) => {
        const stop = (editor as DocumentEditor).services.watchDocuments?.(() => view.dispatch(view.state.tr.setMeta(missingKey, true).setMeta('addToHistory', false)));
        return { destroy: () => stop?.() };
      },
    }),
  ],
}));

/** 문서 링크. short는 파일에 `[[ ]]`로 적혀 있던 것, embed는 앞에 `!`가 붙어 글 사이에 낀 것이다 */
export const wikilinkContent = createInlineContentSpec(
  { type: 'wikilink', propSchema: { target: { default: '' }, heading: { default: '' }, label: { default: '' }, short: { default: false }, embed: { default: false } }, content: 'none' } as const,
  {
    render: ({ props }, _update, editor) => {
      if (props.embed && isImageFile(props.target)) {
        const image = document.createElement('img');
        image.className = 'dd-inline-image';
        image.src = (editor as unknown as DocumentEditor).services.resolveFile?.(props.target) ?? props.target;
        image.alt = props.target;
        const [width] = /^\d+/.exec(props.label) ?? [];
        if (width) image.width = Number(width);
        return { dom: image };
      }
      const dom = document.createElement('a');
      dom.className = 'dd-wikilink';
      dom.dataset.wikilink = '';
      Object.assign(dom.dataset, Object.fromEntries([['target', props.target], ['heading', props.heading], ['label', props.label]].filter(([, value]) => value)));
      dom.textContent = linkText(props);
      return { dom };
    },
  },
  [wikilinkInput, missingLinks(), openOnClick('wikilink', ({ openDocument }, { target, heading }) => openDocument && (() => openDocument({ target, heading: heading || null })))],
);

const stored = inlineAtom('wikilink', 'wikilink', ['target', 'heading', 'label']);
/** `[wikilink target="문서" heading="제목" label="보일 글자"]`. 파일에 `[[ ]]`로 적혀 있던 것은 그 모양 그대로 */
export const StoredWikilink = Node.create({
  name: 'wikilink',
  ...stored,
  renderMarkdown: (node) => {
    const { short, embed, target = '', heading, label } = node.attrs ?? {};
    const typed = short ? writeTypedLink({ target, heading, label }) : null;
    return typed ? `${embed ? '!' : ''}${typed}` : stored.renderMarkdown(node);
  },
});

/** 다른 편집기가 적은 `[[문서#제목|글자]]`. 모양을 기억해 두었다가 그대로 적는다 */
export const TypedWikilink = Extension.create({
  name: 'typedWikilink',
  markdownTokenizer: {
    name: 'typedWikilink',
    level: 'inline',
    start: (src) => src.search(/!?\[\[/),
    tokenize: (src) => {
      const match = /^(!?)\[\[([^[\]\n]+)\]\]/.exec(src);
      const link = match && readTypedLink(match[2]);
      return link ? { type: 'typedWikilink', raw: match[0], attributes: { ...link, short: true, embed: match[1] === '!' } } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'wikilink', attrs: token.attributes }),
});
