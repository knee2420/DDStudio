import { Extension, Mark, type CommandProps } from '@tiptap/core';
import {
  applySuggestion,
  applySuggestions,
  deletion as deletionSpec,
  insertion as insertionSpec,
  isSuggestChangesEnabled,
  modification as modificationSpec,
  revertSuggestion,
  revertSuggestions,
  suggestChanges,
  suggestChangesKey,
  transformToSuggestionTransaction,
} from '@handlewithcare/prosemirror-suggest-changes';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { EditorState, Selection, type Transaction } from '@tiptap/pm/state';
import { AddMarkStep, AddNodeMarkStep } from '@tiptap/pm/transform';
import { isChangeOrigin, participantName } from '../../../common/collaboration';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { documentEditorOf } from '../../../common/tiptapExtension';
import { isMarkdownUpdate } from '../../../common/markdownEditing';

export type SuggestionId = string | number;

export interface Suggestion {
  id: SuggestionId;
  /** 제안한 참여자의 이름. 파일에는 남지 않는다. 혼자 고쳤거나 파일에서 읽은 제안이면 null */
  author: string | null;
  inserted: string;
  deleted: string;
  /** 서식이나 블록 종류를 바꾼 제안 */
  modified: boolean;
  from: number;
  to: number;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    suggestedEdits: {
      /** 켜면 고치는 내용이 바로 적용되지 않고 제안으로 남는다 */
      setSuggesting: (enabled: boolean) => ReturnType;
      /** 범위를 다른 글자로 바꾸자는 제안을 남긴다. 화면이 없어도 된다 (에이전트) */
      suggestReplacement: (options: { from: number; to: number; text: string }) => ReturnType;
      acceptSuggestion: (id: SuggestionId) => ReturnType;
      rejectSuggestion: (id: SuggestionId) => ReturnType;
      acceptAllSuggestions: () => ReturnType;
      rejectAllSuggestions: () => ReturnType;
    };
  }
}

/**
 * 새 제안의 번호. 여러 참여자가 동시에 만들어도 겹치지 않게 임의로 정한다.
 * 함께 고칠 때는 표시만 오가므로 만든 이의 이름도 번호에 적는다: `s<임의>:<이름>`
 */
const newId = (author: string | null = null) => `s${Math.random().toString(36).slice(2, 12)}${author === null ? '' : `:${author}`}`;
const authorOf = (id: SuggestionId): string | null => /^s\w+:(.*)$/s.exec(String(id))?.[1] ?? null;

/** BlockNote가 자기 서식 목록에서 찾지 않게 한다 (댓글 표시와 같은 방법) */
const ignoredByBlockNote = (name: string) => (extension: { name: string }) => (extension.name === name ? { blocknoteIgnore: true } : {});

/** 제안은 CriticMarkup으로 저장한다: 추가 `{++글자++}`, 삭제 `{--글자--}` */
const criticMark = (name: 'insertion' | 'deletion', sign: '+' | '-', spec: typeof insertionSpec) =>
  Mark.create({
    name,
    extendMarkSchema: ignoredByBlockNote(name),
    inclusive: false,
    excludes: spec.excludes,
    addAttributes: () => ({ id: { default: null, rendered: false } }),
    // 취소선도 <del>을 읽으므로 먼저 본다. 번호가 없는 <del>은 취소선이다
    parseHTML: () => spec.parseDOM!.map((rule) => ({ ...rule, priority: 60 })) as never,
    renderHTML: ({ mark }) => (spec.toDOM as (mark: unknown, inline: boolean) => never)(mark, true),
    markdownTokenizer: {
      name,
      level: 'inline',
      start: (src) => src.indexOf(`{${sign}${sign}`),
      tokenize: (src, _tokens, lexer) => {
        const match = new RegExp(`^\\{\\${sign}\\${sign}([\\s\\S]+?)\\${sign}\\${sign}\\}`).exec(src);
        return match ? { type: name, raw: match[0], tokens: lexer.inlineTokens(match[1]) } : undefined;
      },
    },
    parseMarkdown: (token, helpers) => helpers.applyMark(name, helpers.parseInline(token.tokens ?? []), { id: newId() }),
    renderMarkdown: (node, helpers) => `{${sign}${sign}${helpers.renderChildren(node)}${sign}${sign}}`,
  });

export const Insertion = criticMark('insertion', '+', insertionSpec);
export const Deletion = criticMark('deletion', '-', deletionSpec);

/** 서식을 바꾼 제안. CriticMarkup에 표기가 없어서 파일에는 바꾼 결과만 남는다 */
export const Modification = Mark.create({
  name: 'modification',
  extendMarkSchema: ignoredByBlockNote('modification'),
  inclusive: false,
  excludes: modificationSpec.excludes,
  addAttributes: () => ({
    id: { default: null, rendered: false },
    type: { default: '', rendered: false },
    attrName: { default: null, rendered: false },
    previousValue: { default: null, rendered: false },
    newValue: { default: null, rendered: false },
  }),
  parseHTML: () => modificationSpec.parseDOM as never,
  renderHTML: ({ mark }) => (modificationSpec.toDOM as (mark: unknown, inline: boolean) => never)(mark, true),
  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});

/** 편집 제안 */
export const SuggestedEdits = Extension.create({
  name: 'suggestedEdits',
  // 블록 전체를 넣거나 지운 제안은 블록에 표시가 붙는다. 스키마는 기본으로 이를 막아서 풀어 준다
  onBeforeCreate() {
    const { nodes, marks } = this.editor.schema;
    const allowed = [marks.insertion, marks.deletion, marks.modification];
    for (const type of Object.values(nodes)) if (type.markSet && !type.inlineContent) type.markSet = allowed;
  },
  addProseMirrorPlugins: () => [suggestChanges()],
  dispatchTransaction({ transaction, next }) {
    const { state } = this.editor;
    const meta = transaction.getMeta(suggestChangesKey) as { skip?: true } | undefined;
    // 되돌리기, 다른 참여자가 고친 것, 바깥에서 받은 것은 이미 정해진 변경이다
    const settled = transaction.getMeta('history$') || isChangeOrigin(transaction) || isMarkdownUpdate(transaction) || meta?.skip;
    const track = transaction.docChanged && isSuggestChangesEnabled(state) && !settled;
    next(track ? toSuggestion(transaction, state, participantName(documentEditorOf(this.editor))) : transaction);
  },
  addCommands: () => ({
    setSuggesting: (enabled) => ({ tr, dispatch }) => {
      if (dispatch) addMeta(tr, { enabled });
      return true;
    },
    suggestReplacement: ({ from, to, text }) => ({ tr, dispatch, editor }) => {
      if (from > to || to > tr.doc.content.size || (from === to && !text)) return false;
      if (!dispatch) return true;
      const state = EditorState.create({ doc: tr.doc });
      const edit = text ? state.tr.insertText(text, from, to) : state.tr.delete(from, to);
      replay(tr, toSuggestion(edit, state, participantName(documentEditorOf(editor))));
      return true;
    },
    acceptSuggestion: (id) => (props) => run(props, applySuggestion(id)),
    rejectSuggestion: (id) => (props) => run(props, revertSuggestion(id)),
    acceptAllSuggestions: () => (props) => run(props, applySuggestions),
    rejectAllSuggestions: () => (props) => run(props, revertSuggestions),
  }),
});

export const isSuggesting = (editor: DocumentEditor): boolean => isSuggestChangesEnabled(editor.state);

const suggestionCache = new WeakMap<ProseMirrorNode, readonly Suggestion[]>();

function cachedSuggestions(doc: ProseMirrorNode): readonly Suggestion[] {
  const cached = suggestionCache.get(doc);
  if (cached) return cached;
  const suggestions = new Map<SuggestionId, Suggestion>();
  doc.descendants((node, pos) => {
    for (const mark of node.marks) {
      if (!isSuggestion(mark)) continue;
      const { type, attrs } = mark;
      const found = suggestions.get(attrs.id) ?? { id: attrs.id, author: authorOf(attrs.id), inserted: '', deleted: '', modified: false, from: pos, to: pos };
      const text = node.textContent.replaceAll('\u200b', '');
      if (type.name === 'insertion') found.inserted += text;
      else if (type.name === 'deletion') found.deleted += text;
      else found.modified = true;
      found.to = pos + node.nodeSize;
      suggestions.set(attrs.id, found);
    }
  });
  const list = [...suggestions.values()];
  suggestionCache.set(doc, list);
  return list;
}

/** 문서에 남은 제안 목록 */
export function getSuggestions(doc: ProseMirrorNode): Suggestion[] {
  return [...cachedSuggestions(doc)];
}

/** 주어진 선택 범위를 감싸는 제안. 문서가 같으면 캐시에서 바로 찾는다 */
export function suggestionAt(doc: ProseMirrorNode, from: number, to: number): Suggestion | undefined {
  const list = cachedSuggestions(doc);
  if (list.length === 0) return undefined;
  return list.find((item) => item.from <= from && to <= item.to);
}

/** 고치는 변경을 제안하는 변경으로 바꾼다 */
function toSuggestion(edit: Transaction, state: EditorState, author: string | null): Transaction {
  const suggested = transformToSuggestionTransaction(edit, state, () => newId(author));
  const tr = withOwnIds(suggested, state, author);
  if (tr.steps.some((step) => step instanceof AddNodeMarkStep)) markTextInBlocks(tr);
  return tr;
}

/** 라이브러리는 붙어 있는 제안의 번호를 이어 쓴다. 다른 참여자의 제안이면 내 번호로 바꿔서 따로 수락할 수 있게 한다 */
function withOwnIds(suggested: Transaction, state: EditorState, author: string | null): Transaction {
  const ids = new Map<SuggestionId, string>();
  const steps = suggested.steps.map((step) => {
    if (!(step instanceof AddMarkStep || step instanceof AddNodeMarkStep) || !isSuggestion(step.mark)) return step;
    const { id } = step.mark.attrs;
    if (authorOf(id) === author) return step;
    if (!ids.has(id)) ids.set(id, newId(author));
    const mark = step.mark.type.create({ ...step.mark.attrs, id: ids.get(id) });
    return step instanceof AddMarkStep ? new AddMarkStep(step.from, step.to, mark) : new AddNodeMarkStep(step.pos, mark);
  });
  if (ids.size === 0) return suggested;

  const tr = state.tr;
  steps.forEach((step) => tr.step(step));
  tr.setSelection(Selection.fromJSON(tr.doc, suggested.selection.toJSON())).setStoredMarks(suggested.storedMarks);
  // 제안 모드, 되돌리기 묶음처럼 변경에 딸린 정보도 옮긴다
  return Object.assign(tr, { meta: (suggested as unknown as { meta: object }).meta });
}

/**
 * 통째로 더하거나 지운 블록은 블록에만 표시가 붙는다. 블록의 표시는 파일에도 다른 참여자에게도 가지 않으므로,
 * 그 안의 글자에도 같은 표시를 단다. 코드처럼 서식을 쓸 수 없는 글자와 글자가 없는 블록은 달 곳이 없다
 */
function markTextInBlocks(tr: Transaction): void {
  const { storedMarks } = tr;
  tr.doc.descendants((block, pos) => {
    const mark = block.isBlock && block.marks.find(({ type }) => type.name === 'insertion' || type.name === 'deletion');
    if (!mark) return;
    block.descendants((node, offset) => {
      if (node.isInline && !node.marks.some(isSuggestion)) tr.addMark(pos + 1 + offset, pos + 1 + offset + node.nodeSize, mark);
    });
    return false;
  });
  tr.setStoredMarks(storedMarks);
}

const isSuggestion = ({ type }: { type: { name: string } }) => ['insertion', 'deletion', 'modification'].includes(type.name);

/** 수락하거나 거절하는 ProseMirror 명령을 돌려서 그 변경을 Tiptap 명령의 변경에 옮긴다. 이어서 부른 앞의 명령이 고친 문서에서 시작한다 */
function run({ tr, dispatch }: CommandProps, command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean): boolean {
  const blocks = markWholeBlocks(EditorState.create({ doc: tr.doc }).tr);
  const results: Transaction[] = [];
  command(EditorState.create({ doc: blocks.doc }), (result) => results.push(result));
  if (!results.some(({ docChanged }) => docChanged)) return false;
  if (dispatch) [blocks, ...results].forEach((result) => replay(tr, result));
  return true;
}

/** 파일에서 읽거나 다른 참여자에게서 받은 제안은 글자에만 표시가 있다. 글자가 모두 한 제안인 블록은 블록째로 더하거나 지워지게 한다 */
function markWholeBlocks(tr: Transaction): Transaction {
  tr.doc.descendants((block, pos) => {
    if (block.type.name !== 'blockContainer' || block.childCount > 1 || block.marks.some(isSuggestion)) return;
    const text = block.firstChild!;
    const mark = text.firstChild?.marks.find(({ type }) => type.name === 'insertion' || type.name === 'deletion');
    if (mark && text.isTextblock && text.children.every((child) => mark.isInSet(child.marks))) tr.addNodeMark(pos, mark);
  });
  return tr;
}

function replay(target: Transaction, source: Transaction): void {
  source.steps.forEach((step) => target.step(step));
  addMeta(target, { skip: true });
}

/** 이어서 부른 명령이 적은 것을 지우지 않고 더한다 */
const addMeta = (tr: Transaction, meta: { enabled?: boolean; skip?: true }) => tr.setMeta(suggestChangesKey, { ...tr.getMeta(suggestChangesKey), ...meta });
