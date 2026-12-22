import { Extension, type Editor, type JSONContent } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { blockText, findTargets, type DocumentRange, type DocumentTarget } from './documentTarget';
import { replaceBlocks, replaceInline } from './replaceBlocks';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    markdownEditing: {
      /**
       * 가리키는 자리를 Markdown으로 바꾼다. 달라진 부분만 고친다. 제목을 가리키면 제목까지 바꾼다.
       * 자리가 없거나 둘 이상이면 하지 않는다. 제안 모드면 제안으로 남는다
       */
      replaceMarkdown: (options: { at: DocumentTarget | DocumentRange; markdown: string }) => ReturnType;
      /**
       * 바깥에서 바뀐 문서(다른 프로그램이 고친 파일 등)를 받는다. 달라진 부분만 고쳐서 커서와 되돌리기가 남는다.
       * 저장된 내용을 받은 것이므로 제안으로 남기지 않고 EditorView의 onChange로도 알리지 않는다
       */
      updateMarkdown: (markdown: string) => ReturnType;
    };
  }
}

const UPDATED = 'updateMarkdown';

/** 바깥에서 받은 변경인지 */
export const isMarkdownUpdate = (transaction: Transaction): boolean => transaction.getMeta(UPDATED) === true;

/** 문서의 자리를 Markdown으로 읽고 바꾼다 */
export const MarkdownEditing = Extension.create({
  name: 'markdownEditing',
  addCommands: () => ({
    replaceMarkdown: ({ at, markdown }) => ({ tr, state, dispatch, commands, editor }) => {
      const ranges = findRangesIn(editor, tr.doc, at);
      if (ranges.length !== 1) return false;
      if (!dispatch) return true;
      const [{ from, to }] = ranges;
      const content = editor.markdown!.parse(markdown).content!;
      const { parent, parentOffset } = tr.doc.resolve(from);
      if (!parent.inlineContent) {
        replaceBlocks(tr, from, to, markdown.trim() ? content.map((block) => state.schema.nodeFromJSON(block)) : []);
        return true;
      }
      const inline = parent.type.spec.code
        ? Fragment.from(markdown ? state.schema.text(markdown) : null)
        : content.length === 1 && content[0].type === 'paragraph' && state.schema.nodeFromJSON(content[0]).content;
      // 문단 여럿이나 목록이면 그 자리에서 블록을 나눠 넣는다
      if (!inline) return commands.insertContentAt({ from, to }, content);
      replaceInline(tr, from, parent.content.cut(parentOffset, parentOffset + to - from), inline);
      return true;
    },
    updateMarkdown: (markdown) => ({ tr, state, dispatch, editor }) => {
      if (!dispatch) return true;
      const { attrs, content } = editor.markdown!.parse(markdown);
      const [{ from, to }] = findTargets(tr.doc, {});
      replaceBlocks(tr, from, to, content!.map((block) => state.schema.nodeFromJSON(block)));
      const frontmatter = attrs?.frontmatter ?? '';
      if (frontmatter !== tr.doc.attrs.frontmatter) tr.setDocAttribute('frontmatter', frontmatter);
      tr.setMeta(UPDATED, true);
      return true;
    },
  }),
});

/** 가리키는 자리를 모두 찾는다. 비어 있으면 없는 것이고, 둘 이상이면 제목이나 더 긴 인용문으로 좁힌다 */
export const findRanges = (editor: Editor, target: DocumentTarget): DocumentRange[] => findRangesIn(editor, editor.state.doc, target);

/**
 * 명령처럼 아직 화면에 넣지 않은 문서에서 찾는다.
 * 읽은 Markdown에서 옮겨 적은 인용문이면 `**굵게**` 같은 표기가 들어 있다. 그대로 찾아 없으면 표기를 읽고 다시 찾는다
 */
export function findRangesIn(editor: Editor, doc: ProseMirrorNode, target: DocumentTarget | DocumentRange): DocumentRange[] {
  if ('from' in target) return [target];
  const found = findTargets(doc, target);
  if (found.length > 0 || !target.quote) return found;
  const parsed = editor.schema.nodeFromJSON(editor.markdown!.parse(target.quote));
  let quote: string | null = null;
  parsed.descendants((node) => {
    if (quote === null && node.isTextblock) quote = blockText(node);
  });
  return quote ? findTargets(doc, { ...target, quote }) : [];
}

/** 가리키는 자리를 Markdown으로 읽는다. 자리가 없거나 둘 이상이면 null. 문서 전체를 읽으면 속성도 들어 있다 */
export function readMarkdown(editor: Editor, target: DocumentTarget | DocumentRange = {}): string | null {
  const { doc } = editor.state;
  if (Object.values(target).every((value) => value === undefined)) return editor.getMarkdown();
  const ranges = findRangesIn(editor, doc, target);
  if (ranges.length !== 1) return null;
  const [{ from, to }] = ranges;
  const { parent, parentOffset } = doc.resolve(from);
  if (!parent.inlineContent) return write(editor, doc.slice(from, to).content.toJSON());
  if (parent.type.spec.code) return doc.textBetween(from, to);
  const content = parent.content.cut(parentOffset, parentOffset + to - from).toJSON();
  return write(editor, [{ type: 'paragraph', content }]).trimEnd();
}

const write = (editor: Editor, content: JSONContent[]) => editor.markdown!.serialize({ type: 'doc', content });
