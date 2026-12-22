import { BlockNoteSchema, type BlockNoteEditorOptions, type Dictionary, type InlineContentSpecs } from '@blocknote/core';
import { withCollaboration } from '@blocknote/core/yjs';
import { Extension, type JSONContent } from '@tiptap/core';
import { basicBlocks } from './basicBlocks';
import { basicEditing } from './basicEditing';
import { collaborationOptions, sharedContent } from './collaboration';
import type { CollaborationSession } from './collaborationSession';
import { DocumentEditor, type Contribution } from './DocumentEditor';
import { documentMarkdown } from './markdown/markdown';
import { tiptapExtension } from './tiptapExtension';

export interface DocumentEditorOptions {
  /** 처음 내용 (Markdown) */
  markdown: string;
  /** 켤 기능. contribExtensions()나 contribViewExtensions()의 결과, 또는 앱이 더하는 기능 */
  extensions?: readonly Contribution[];
  /** 함께 고치는 문서. 넘기면 에이전트도 사람과 같은 문서를 동시에 고친다 */
  collaboration?: CollaborationSession;
  /** 메뉴와 안내 글자의 문구. 화면이 넘긴다 */
  dictionary?: Dictionary;
  /** 그 밖에 BlockNote에 그대로 넘길 것 */
  options?: Partial<BlockNoteEditorOptions<any, any, any>>;
}

/** 편집기를 연다. 화면에 붙이는 것은 EditorView, 화면 없이 쓰는 것은 createEditor다 */
export function openDocumentEditor(given: DocumentEditorOptions): DocumentEditor {
  const { markdown, extensions = [], collaboration, dictionary, options = {} } = given;
  const all = [basicBlocks, basicEditing, ...extensions];
  const merged = <Key extends 'blocks' | 'inlineContents' | 'styles'>(key: Key) => Object.assign({}, ...all.map((contribution) => contribution[key])) as NonNullable<Contribution[Key]>;
  const content = initialContent(() => documentMarkdown(extensions).parse(markdown));
  const base: Partial<BlockNoteEditorOptions<any, any, any>> = {
    ...options,
    schema: BlockNoteSchema.create({ blockSpecs: merged('blocks'), inlineContentSpecs: merged('inlineContents') as InlineContentSpecs, styleSpecs: merged('styles') }),
    ...(dictionary && { dictionary }),
    extensions: [...all.flatMap(({ extensions = [] }) => extensions), ...(collaboration ? sharedContent(collaboration, content) : [content]), ...(options.extensions ?? [])],
    tables: { splitCells: true, cellBackgroundColor: true, headers: true },
  };
  const blockNote = collaboration ? withCollaboration({ ...base, collaboration: collaborationOptions(collaboration) }) : base;
  return new DocumentEditor(blockNote, extensions, documentMarkdown(extensions), collaboration?.user ?? null);
}

/**
 * 처음 내용을 넣는다. BlockNote의 initialContent는 블록이 아는 속성만 받아서 링크의 제목이나 문서 속성이 사라진다.
 * 그래서 편집기가 문서를 만들기 바로 전에 바꿔 끼운다
 */
const initialContent = (read: () => JSONContent) =>
  tiptapExtension(
    Extension.create({
      name: 'initialContent',
      onBeforeCreate() {
        this.editor.options.content = read();
      },
    }),
  );
