import { Extension, InputRule } from '@tiptap/core';
import { typeOf } from '../../../common/blocks';
import { moveFrontmatterKey, readFrontmatter, renameFrontmatterKey, updateFrontmatter, type PropertyValue } from './frontmatter';
import { EMPTY_VALUES, type PropertyKind } from './propertyKind';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    frontmatter: {
      /** 문서의 속성을 바꾼다. 넘긴 것만 바뀌고, 값이 undefined면 지운다. 읽을 수 없는 frontmatter면 고치지 않는다 */
      setProperties: (changes: Record<string, PropertyValue | undefined>) => ReturnType;
      /** 그 종류의 빈 속성을 더한다. 이미 있는 이름이면 하지 않는다 */
      addProperty: (options: { name: string; kind: PropertyKind }) => ReturnType;
      /** 속성의 이름을 바꾼다. 이미 있는 이름이면 하지 않는다 */
      renameProperty: (options: { from: string; to: string }) => ReturnType;
      /** 속성의 자리를 다른 속성 자리로 옮긴다 */
      moveProperty: (options: { from: string; to: string }) => ReturnType;
    };
  }
}

/** 문서 속성(frontmatter)을 고치는 명령과 입력 규칙 */
export const FrontmatterEditing = Extension.create({
  name: 'frontmatterEditing',
  // 구분선 규칙보다 먼저 본다
  priority: 1000,
  addCommands: () => ({
    setProperties: (changes) => ({ tr, dispatch }) => {
      const next = updateFrontmatter(tr.doc.attrs.frontmatter, changes);
      if (next === null) return false;
      if (dispatch) tr.setDocAttribute('frontmatter', next);
      return true;
    },
    addProperty: ({ name, kind }) => ({ tr, commands }) => {
      const { frontmatter } = tr.doc.attrs;
      const exists = frontmatter && name in (readFrontmatter(frontmatter) ?? {});
      return !exists && commands.setProperties({ [name]: EMPTY_VALUES[kind] });
    },
    renameProperty: ({ from, to }) => ({ tr, dispatch }) => {
      const next = renameFrontmatterKey(tr.doc.attrs.frontmatter, from, to);
      if (next === null) return false;
      if (dispatch) tr.setDocAttribute('frontmatter', next);
      return true;
    },
    moveProperty: ({ from, to }) => ({ tr, dispatch }) => {
      const next = moveFrontmatterKey(tr.doc.attrs.frontmatter, from, to);
      if (next === null) return false;
      if (dispatch) tr.setDocAttribute('frontmatter', next);
      return true;
    },
  }),
  addInputRules: () => [
    // 속성이 없는 문서의 맨 위에서 `---`를 치면 속성이 생긴다. 다른 줄에서는 구분선이 된다
    new InputRule({
      find: /^---$/,
      handler: ({ state, range }) => {
        const { tr, doc } = state;
        // 첫 블록의 글은 3에서 시작한다 (문서 > 묶음 > 상자 > 글)
        if (range.from !== 3 || typeOf(doc.firstChild!.firstChild!) !== 'paragraph' || doc.attrs.frontmatter) return null;
        tr.delete(range.from, range.to).setDocAttribute('frontmatter', '---\n---\n\n');
      },
    }),
  ],
});
