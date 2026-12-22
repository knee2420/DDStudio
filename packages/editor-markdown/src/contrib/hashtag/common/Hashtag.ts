import { mergeAttributes, Node, nodeInputRule } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';
import { servicesOf } from '../../../common/services';

/** 태그. `[tag name="여행/일본"]` */
export const Hashtag = Node.create({
  name: 'hashtag',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ name: { default: '', parseHTML: (element) => element.dataset.tag ?? '', renderHTML: ({ name }) => ({ 'data-tag': name }) } }),
  parseHTML: () => [{ tag: 'span[data-tag]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes({ class: 'dd-hashtag' }, HTMLAttributes), `#${node.attrs.name}`],
  renderText: ({ node }) => `#${node.attrs.name}`,
  addInputRules() {
    // `#글자`와 띄어쓰기. 숫자만으로는 태그가 되지 않는다
    return [nodeInputRule({ find: /(?:^|\s)(#(?=[\p{N}_/-]*\p{L})([\p{L}\p{N}_/-]+))\s$/u, type: this.type, getAttributes: ([, , name]) => ({ name }) })];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClickOn: (_view, _pos, node, _nodePos, _event, direct) => {
            const { openTag } = servicesOf(this.editor);
            if (!direct || node.type.name !== 'hashtag' || !openTag) return false;
            openTag(node.attrs.name);
            return true;
          },
        },
      }),
    ];
  },
  ...inlineAtom('hashtag', 'tag', ['name']),
});
