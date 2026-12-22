import { Extension } from '@tiptap/core';

const hidden = (value: unknown) => ({ default: value, rendered: false });

/**
 * 원본 Markdown의 자잘한 모양. 화면에는 보이지 않고, 저장할 때 원본과 같게 쓰려고 들고 있는다.
 * BlockNote의 블록이 모르는 속성이라 Tiptap의 방식으로 더한다
 */
export const StoredDetails = Extension.create({
  name: 'storedDetails',
  addGlobalAttributes: () => [
    // 문서 맨 앞의 속성 원문. 본문에 없으므로 전체를 지워도 남고, 되돌리기는 함께 된다
    { types: ['doc'], attributes: { frontmatter: hidden('') } },
    { types: ['hardBreak'], attributes: { source: hidden(null) } },
    { types: ['link'], attributes: { title: hidden(null), bare: hidden(false), reference: hidden(null) } },
    { types: ['numberedListItem'], attributes: { listType: hidden(null) } },
    // 왼쪽 맞춤이라고 적은 열인지. 안 적어도 왼쪽이라 BlockNote의 맞춤만으로는 가릴 수 없다
    { types: ['tableCell', 'tableHeader'], attributes: { leftAligned: hidden(false) } },
  ],
});
