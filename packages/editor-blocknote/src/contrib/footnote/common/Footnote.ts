import { createInlineContentSpec, type BlockConfig } from '@blocknote/core';
import { Extension, Node } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { contentNode } from '../../../common/blocks';
import { bodyKeyboard } from '../../../common/blockSpec';
import { createEditor } from '../../../common/createEditor';
import type { Contribution } from '../../../common/DocumentEditor';
import { blockText, type DocumentRange, type DocumentTarget } from '../../../common/documentTarget';
import { EditorError } from '../../../common/editorError';
import { findRangesIn, readBlocks } from '../../../common/markdownEditing';
import { documentEditorOf } from '../../../common/tiptapExtension';

export interface AddFootnoteOptions {
  /** 각주 번호를 붙일 자리. 비우면 현재 커서 위치 */
  at?: DocumentTarget | DocumentRange;
  /** `at` 범위(또는 문서 전체)에서 특정 글자 바로 뒤에 붙일 때 */
  afterText?: string;
  /** `afterText`의 몇 번째 출현인지 (1부터, 기본 1) */
  nth?: number;
  /** 각주 내용 (Markdown). 비우면 빈 각주를 만들고 커서를 이동한다 */
  note?: string;
}

export interface InsertFootnoteMarkdownOptions {
  /** 대상 블록의 원문 오프셋 범위. 지정하면 그 블록 안에서 `afterText`를 찾는다 */
  blockRange?: { start: number; end: number };
  /** 각주 번호를 붙일 바로 앞 글자 */
  afterText: string;
  /** 몇 번째 출현인지 (1부터, 기본 1) */
  nth?: number;
  /** 각주 내용 (Markdown) */
  note: string;
  /** 사용할 기능 확장 목록 */
  extensions?: readonly Contribution[];
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    footnote: {
      /**
       * 각주를 단다.
       * - 인자 없음(UI `/` 메뉴): 커서 자리에 번호를 넣고, 문서 끝에 빈 각주를 만든 뒤 커서를 옮긴다.
       * - 옵션 전달(프로그래밍·헤드리스): 지정 자리에 번호를 넣고, 문서 끝에 `note`를 파싱한 각주를 붙인다.
       */
      addFootnote: (options?: AddFootnoteOptions) => ReturnType;
    };
  }
}

/** 각주 내용 */
export const footnoteConfig = { type: 'footnote', propSchema: { label: { default: '1' } }, content: 'inline' } as const satisfies BlockConfig;
export const footnoteRules = { meta: { defining: true, isolating: true }, experimental_keyboard: bodyKeyboard };

/** 본문의 각주 번호 */
export const footnoteReference = createInlineContentSpec(
  { type: 'footnoteReference', propSchema: { label: { default: '1' } }, content: 'none' } as const,
  {
    render: ({ props }) => {
      const dom = document.createElement('sup');
      dom.className = 'dd-footnote-reference';
      dom.dataset.footnote = props.label;
      dom.textContent = props.label;
      return { dom };
    },
  },
);

export const FootnoteCommands = Extension.create({
  name: 'footnoteCommands',
  addCommands: () => ({
    addFootnote: (options) => ({ tr, state, dispatch, editor: tiptap }) => {
      const editor = documentEditorOf(tiptap);
      let insertPos: number | null = null;
      const isInteractive = options === undefined;

      if (isInteractive) {
        insertPos = tr.selection.to;
      } else if (options.at !== undefined) {
        const ranges = findRangesIn(editor, tr.doc, options.at);
        if (ranges.length !== 1) return false;
        const [range] = ranges;
        if (options.afterText !== undefined) {
          insertPos = findNthAfterInRange(tr.doc, range, options.afterText, options.nth ?? 1);
        } else {
          insertPos = range.to;
        }
      } else if (options.afterText !== undefined) {
        const ranges = findRangesIn(editor, tr.doc, { quote: options.afterText });
        const picked = ranges[(options.nth ?? 1) - 1];
        insertPos = picked ? picked.to : null;
      } else {
        insertPos = tr.selection.to;
      }

      if (insertPos === null) return false;
      const $pos = tr.doc.resolve(insertPos);
      if (!$pos.parent.inlineContent || $pos.parent.type.spec.code) return false;
      if (!dispatch) return true;

      const { blockContainer, blockGroup, footnote, footnoteReference } = state.schema.nodes;
      const label = nextLabel(tr.doc);

      if (isInteractive) {
        tr.replaceSelectionWith(footnoteReference.create({ label }), false);
      } else {
        tr.insert(insertPos, footnoteReference.create({ label }));
      }

      const container = buildFootnoteContainer(editor, { blockContainer, blockGroup, footnote }, label, options?.note);
      const at = tr.doc.content.size - 1;
      tr.insert(at, container);
      if (options?.note === undefined) {
        tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView();
      }
      return true;
    },
  }),
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClickOn: (view, _pos, node, _nodePos, _event, direct) => {
            if (!direct || node.type.name !== 'footnoteReference') return false;
            const target = findFootnotePos(view.state.doc, String(node.attrs.label ?? ''));
            if (target === null) return false;
            if (view.editable) {
              view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(target))).scrollIntoView());
              view.focus();
            }
            if (typeof Element !== 'undefined') {
              const dom = view.domAtPos(target).node;
              (dom instanceof Element ? dom : dom.parentElement)?.closest('.dd-footnote')?.scrollIntoView({ block: 'nearest' });
            }
            return true;
          },
        },
      }),
    ];
  },
});

function findFootnotePos(doc: ProseMirrorNode, label: string): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found === null && node.type.name === 'footnote' && String(node.attrs.label ?? '') === label) found = pos + 1;
  });
  return found;
}

/** 비어 있는 가장 작은 번호 */
function nextLabel(doc: ProseMirrorNode): string {
  const used = new Set<string>();
  doc.descendants((node) => void (node.type.name.startsWith('footnote') && used.add(node.attrs.label)));
  let label = 1;
  while (used.has(String(label))) label += 1;
  return String(label);
}

function findNthAfterInRange(doc: ProseMirrorNode, range: DocumentRange, wanted: string, nth: number): number | null {
  if (!wanted || nth < 1) return null;
  let seen = 0;
  let found: number | null = null;
  doc.nodesBetween(range.from, range.to, (node, pos) => {
    if (found !== null || !node.isTextblock) return false;
    const text = blockText(node);
    const localStart = Math.max(0, range.from - (pos + 1));
    const localEnd = Math.min(text.length, range.to - (pos + 1));
    const slice = text.slice(localStart, localEnd);
    for (let at = slice.indexOf(wanted); at >= 0; at = slice.indexOf(wanted, at + wanted.length)) {
      seen += 1;
      if (seen === nth) {
        found = pos + 1 + localStart + at + wanted.length;
        return false;
      }
    }
    return false;
  });
  return found;
}

function buildFootnoteContainer(
  editor: ReturnType<typeof documentEditorOf>,
  nodes: { blockContainer: ProseMirrorNode['type']; blockGroup: ProseMirrorNode['type']; footnote: ProseMirrorNode['type'] },
  label: string,
  note?: string,
): ProseMirrorNode {
  const { blockContainer, blockGroup, footnote } = nodes;
  if (!note || note.trim() === '') return blockContainer.create(null, footnote.create({ label }));
  const { blocks } = readBlocks(editor, note.trim());
  if (blocks.length === 0) return blockContainer.create(null, footnote.create({ label }));
  const [first, ...rest] = blocks;
  const head = contentNode(first!);
  if (head.type.name === 'paragraph') {
    // 첫 문단 하위 자식 + 이어지는 블록들을 모두 각주 안의 하위 블록으로 담는다
    const extraChildren: ProseMirrorNode[] = [];
    if (first!.childCount > 1 && first!.lastChild?.type.name === 'blockGroup') {
      first!.lastChild.forEach((child) => extraChildren.push(child));
    }
    extraChildren.push(...rest);
    const children = [footnote.create({ label }, head.content)];
    if (extraChildren.length > 0) children.push(blockGroup.create(null, Fragment.from(extraChildren)));
    return blockContainer.create(null, Fragment.from(children));
  }
  return blockContainer.create(null, Fragment.from([footnote.create({ label }), blockGroup.create(null, Fragment.from(blocks))]));
}

function nthRawIndex(text: string, wanted: string, nth: number): number {
  let at = -1;
  for (let count = 0; count < nth; count += 1) {
    at = text.indexOf(wanted, at + 1);
    if (at < 0) return -1;
  }
  return at;
}

/**
 * Markdown 원문에 각주를 단다.
 * 실제 헤드리스 편집기(`createEditor` + `addFootnote` + `StoredFootnote`)를 거쳐
 * 코드 블록 검증, AST 기반 빈 최소 번호 발번, 4칸 들여쓰기 직렬화를 UI와 100% 동일하게 수행하면서
 * 건드리지 않은 본문 영역은 원문 그대로(diff 0) 보존한다.
 */
export function insertFootnoteInMarkdown(markdown: string, options: InsertFootnoteMarkdownOptions): string {
  const { blockRange, afterText, nth = 1, note, extensions = [] } = options;
  const regionStart = blockRange?.start ?? 0;
  const regionEnd = blockRange?.end ?? markdown.length;
  const region = markdown.slice(regionStart, regionEnd);
  const matchAt = nthRawIndex(region, afterText, nth);
  if (matchAt < 0) throw new EditorError('footnoteTargetNotFound');

  const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
  const editor = createEditor({ markdown, extensions });
  try {
    // 1. 대상 블록이 코드 블록이면 ProseMirror 스키마 기준으로 거부
    const { blocks: regionBlocks } = readBlocks(editor, region);
    if (regionBlocks.length === 1 && contentNode(regionBlocks[0]!).type.spec.code) {
      throw new EditorError('footnoteInCodeBlock');
    }

    // 2. UI와 동일한 `nextLabel(doc)` + `buildFootnoteContainer` + `StoredFootnote` 직렬화 실행
    const label = nextLabel(editor.state.doc);
    const { blockContainer, blockGroup, footnote } = editor.state.schema.nodes;
    const container = buildFootnoteContainer(editor, { blockContainer, blockGroup, footnote }, label, note);
    const renderedFootnote = editor.markdown.serialize({ type: 'doc', content: [container.toJSON()] }).trimEnd().replaceAll(/\r?\n/g, newline);

    // 3. 원문 대상 위치에 `[^label]` 삽입 + 문서 끝에 각주 정의 추가 (건드리지 않은 줄 diff = 0)
    const insertAt = regionStart + matchAt + afterText.length;
    const withRef = `${markdown.slice(0, insertAt)}[^${label}]${markdown.slice(insertAt)}`;
    const trailing = /\r?\n$/.exec(withRef)?.[0] ?? '';
    const trimmedBody = withRef.replace(/(?:\r?\n)+$/, '');
    return `${trimmedBody}${newline}${newline}${renderedFootnote}${trailing || newline}`;
  } finally {
    editor.destroy();
  }
}

/** 번호의 저장 표기 `[^1]` */
export const StoredFootnoteReference = Node.create({
  name: 'footnoteReference',
  markdownTokenizer: {
    name: 'footnoteReference',
    level: 'inline',
    start: (src) => src.indexOf('[^'),
    tokenize: (src) => {
      const match = /^\[\^([^\]\s]+)\]/.exec(src);
      return match ? { type: 'footnoteReference', raw: match[0], label: match[1] } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'footnoteReference', attrs: { label: token.label } }),
  renderMarkdown: (node) => `[^${node.attrs?.label}]`,
});

/** 내용의 저장 표기 `[^1]: 내용` */
export const StoredFootnote = Node.create({
  name: 'footnote',
  markdownTokenizer: {
    name: 'footnote',
    level: 'block',
    start: (src) => src.search(/(?<=\n)\[\^[^\]\s]+\]:/),
    tokenize: (src, _tokens, lexer) => {
      // 이어지는 줄은 네 칸(또는 두 칸) 들여 쓴다
      const match = /^\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n+(?: {2,}|\t)[^\n]+)*)(?:\n+|$)/.exec(src);
      if (!match) return undefined;
      return { type: 'footnote', raw: match[0], label: match[1], tokens: lexer.blockTokens(match[2].replace(/^(?: {1,4}|\t)/gm, '')) };
    },
  },
  parseMarkdown: (token, helpers) => ({ type: 'footnote', attrs: { label: token.label }, content: helpers.parseChildren(token.tokens ?? []) }),
  renderMarkdown: (node, helpers) => `[^${node.attrs?.label}]: ${helpers.renderChildren(node.content ?? [], '\n\n').replace(/\n(?=[^\n])/g, '\n    ')}`,
});
