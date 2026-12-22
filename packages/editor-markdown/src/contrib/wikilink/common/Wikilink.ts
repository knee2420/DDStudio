import { mergeAttributes, Node, nodeInputRule } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { linkText, parseTypedLink, type DocumentLink } from '../../../common/documentLink';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';
import { servicesOf } from '../../../common/services';

/** 문서 링크. `[wikilink target="문서" heading="제목" label="보일 글자"]` */
export const Wikilink = Node.create({
  name: 'wikilink',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    target: { default: '', parseHTML: (element) => element.dataset.target ?? '', renderHTML: ({ target }) => ({ 'data-target': target }) },
    heading: { default: null, parseHTML: (element) => element.dataset.heading ?? null, renderHTML: ({ heading }) => (heading ? { 'data-heading': heading } : {}) },
    label: { default: null, parseHTML: (element) => element.dataset.label ?? null, renderHTML: ({ label }) => (label ? { 'data-label': label } : {}) },
  }),
  parseHTML: () => [{ tag: 'a[data-wikilink]', priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'a',
    mergeAttributes({ 'data-wikilink': '', class: 'dd-wikilink' }, HTMLAttributes),
    linkText(node.attrs as DocumentLink),
  ],
  renderText: ({ node }) => linkText(node.attrs as DocumentLink),
  addInputRules() {
    // 입력할 때만 쓰는 줄임말이다. 저장은 위의 표기로 한다
    return [nodeInputRule({ find: /(?:^|[^!])(\[\[([^[\]\n]+)\]\])$/, type: this.type, getAttributes: (match) => ({ ...parseTypedLink(match[2]) }) })];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClickOn: (_view, _pos, node, _nodePos, _event, direct) => {
            const { openDocument } = servicesOf(this.editor);
            if (!direct || node.type.name !== 'wikilink' || !openDocument) return false;
            const { target, heading } = node.attrs as DocumentLink;
            openDocument({ target, heading });
            return true;
          },
        },
      }),
    ];
  },
  ...inlineAtom('wikilink', 'wikilink', ['target', 'heading', 'label']),
});
