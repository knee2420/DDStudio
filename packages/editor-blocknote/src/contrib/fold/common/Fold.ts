import { createExtension } from '@blocknote/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { DocumentEditor } from '../../../common/DocumentEditor';

/** 접을 수 있는 블록 하나 */
export interface FoldPlace {
  id: string;
  /** 접는 단추를 놓을 자리 */
  at: number;
  /** 접으면 가릴 블록들 */
  hidden: { from: number; to: number }[];
}

/** 제목은 같거나 높은 다음 제목 앞까지, 목록은 딸린 항목을 접는다 */
export function findFolds(doc: Node): FoldPlace[] {
  const found: FoldPlace[] = [];
  const visit = (group: Node, start: number) => {
    const rows: { node: Node; from: number; level: number | null }[] = [];
    group.forEach((node, offset) => {
      const content = node.firstChild;
      if (node.type.name !== 'blockContainer' || !content) return void rows.push({ node, from: start + offset, level: null });
      rows.push({ node, from: start + offset, level: content.type.name === 'heading' ? Number(content.attrs.level) : null });
      const children = node.childCount > 1 ? node.lastChild! : null;
      if (children?.type.name === 'blockGroup') {
        const from = start + offset + 1 + content.nodeSize;
        // 토글은 BlockNote의 단추로 접는다
        if (/(?<!^toggle)ListItem$/.test(content.type.name)) found.push({ id: String(node.attrs.id), at: start + offset + 2, hidden: [{ from, to: from + children.nodeSize }] });
        visit(children, from + 1);
      }
    });
    rows.forEach(({ node, from, level }, index) => {
      if (level === null) return;
      const next = rows.findIndex((row, at) => at > index && row.level !== null && row.level <= level);
      const under = rows.slice(index + 1, next < 0 ? undefined : next);
      if (under.length > 0) found.push({ id: String(node.attrs.id), at: from + 2, hidden: under.map((row) => ({ from: row.from, to: row.from + row.node.nodeSize })) });
    });
  };
  const top = doc.firstChild;
  if (top) visit(top, 1);
  return found;
}

interface FoldState {
  folded: ReadonlySet<string>;
  decorations: DecorationSet;
}
const key = new PluginKey<FoldState>('fold');

/** 접은 것은 화면에만 남는다. 파일에는 적지 않는다 */
export function setFolded(editor: DocumentEditor, folded: ReadonlySet<string>): void {
  editor.view.dispatch(editor.state.tr.setMeta(key, folded).setMeta('addToHistory', false));
}
export const foldedOf = (editor: DocumentEditor): ReadonlySet<string> => key.getState(editor.state)?.folded ?? new Set();
export const foldAll = (editor: DocumentEditor): void => setFolded(editor, new Set(findFolds(editor.state.doc).map(({ id }) => id)));

export const fold = createExtension(({ editor }) => ({
  key: 'fold',
  prosemirrorPlugins: [
    new Plugin<FoldState>({
      key,
      state: {
        init: (_config, state) => ({ folded: new Set(), decorations: decorate(state, new Set(), editor as DocumentEditor) }),
        apply(tr, before, _old, state) {
          const next = tr.getMeta(key) as ReadonlySet<string> | undefined;
          if (!next && !tr.docChanged && !(tr.selectionSet && before.folded.size > 0)) return before;
          const folded = new Set(next ?? before.folded);
          // 접힌 곳에 커서가 들어가면(찾기, 목차, 링크) 펼친다
          if (!next && tr.selectionSet) for (const { id, hidden } of findFolds(state.doc)) if (hidden.some(({ from, to }) => state.selection.from > from && state.selection.from < to)) folded.delete(id);
          return { folded, decorations: decorate(state, folded, editor as DocumentEditor) };
        },
      },
      props: { decorations: (state) => key.getState(state)?.decorations },
    }),
  ],
}));

function decorate({ doc }: EditorState, folded: ReadonlySet<string>, editor: DocumentEditor): DecorationSet {
  const text = editor.services.language === 'en' ? { fold: 'Fold', unfold: 'Unfold' } : { fold: '접기', unfold: '펼치기' };
  return DecorationSet.create(
    doc,
    findFolds(doc).flatMap(({ id, at, hidden }) => {
      const isFolded = folded.has(id);
      const button = Decoration.widget(
        at,
        () => {
          const element = document.createElement('button');
          element.type = 'button';
          element.className = 'dd-fold';
          element.contentEditable = 'false';
          element.tabIndex = -1;
          element.toggleAttribute('data-folded', isFolded);
          element.setAttribute('aria-label', isFolded ? text.unfold : text.fold);
          element.addEventListener('mousedown', (event) => event.preventDefault());
          element.addEventListener('click', () => {
            const next = new Set(foldedOf(editor));
            if (!next.delete(id)) next.add(id);
            setFolded(editor, next);
          });
          return element;
        },
        { key: `fold:${id}:${isFolded}`, side: -1, ignoreSelection: true },
      );
      return [button, ...(isFolded ? hidden.map(({ from, to }) => Decoration.node(from, to, { class: 'dd-folded-away' })) : [])];
    }),
  );
}
