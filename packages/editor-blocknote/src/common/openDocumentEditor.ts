import { BlockNoteSchema, type BlockNoteEditorOptions, type Dictionary, type InlineContentSpecs } from '@blocknote/core';
import { withCollaboration } from '@blocknote/core/yjs';
import { Extension, type JSONContent } from '@tiptap/core';
import { basicBlocks } from './basicBlocks';
import { basicEditing } from './basicEditing';
import { collaborationOptions, sharedContent } from './collaboration';
import type { CollaborationSession } from './collaborationSession';
import { DocumentEditor, type Contribution } from './DocumentEditor';
import { documentMarkdown } from './markdown/markdown';
import { withoutMeasure, type Measure } from './measure';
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
  /** 안에서 하는 일을 잰다. 비우면 재지 않는다 */
  measure?: Measure;
}

/** 편집기를 연다. 화면에 붙이는 것은 EditorView, 화면 없이 쓰는 것은 createEditor다 */
export function openDocumentEditor(given: DocumentEditorOptions): DocumentEditor {
  const { measure = withoutMeasure } = given;
  return measure('editor.create', () => build(given, measure));
}

function build({ markdown, extensions = [], collaboration, dictionary, options = {} }: DocumentEditorOptions, measure: Measure): DocumentEditor {
  const all = [basicBlocks, basicEditing, ...extensions];
  const merged = <Key extends 'blocks' | 'inlineContents' | 'styles'>(key: Key) => Object.assign({}, ...all.map((contribution) => contribution[key])) as NonNullable<Contribution[Key]>;
  const converter = measure('markdown.prepare', () => documentMarkdown(extensions));
  const content = initialContent(() => measure('markdown.parse', () => converter.parse(markdown)));
  const base: Partial<BlockNoteEditorOptions<any, any, any>> = {
    ...options,
    schema: measure('editor.schema', () => BlockNoteSchema.create({ blockSpecs: merged('blocks'), inlineContentSpecs: merged('inlineContents') as InlineContentSpecs, styleSpecs: merged('styles') })),
    ...(dictionary && { dictionary }),
    extensions: [...all.flatMap(({ extensions = [] }) => extensions), ...(collaboration ? sharedContent(collaboration, content) : [content]), ...(options.extensions ?? [])],
    links: { onClick: openLink, ...options.links },
    tables: { splitCells: true, cellBackgroundColor: true, headers: true },
  };
  const blockNote = collaboration ? withCollaboration({ ...base, collaboration: collaborationOptions(collaboration) }) : base;
  return new DocumentEditor(blockNote, extensions, converter, collaboration?.user ?? null);
}

/** 어디서 열지는 앱이 정한다. 앱이 넣지 않았으면 BlockNote가 하던 대로 새 창 */
const openLink: NonNullable<NonNullable<BlockNoteEditorOptions<any, any, any>['links']>['onClick']> = (event, editor) => {
  const href = (event.target as Element).closest('a')?.getAttribute('href');
  if (!href) return false;
  const { openLink: open } = (editor as DocumentEditor).services;
  if (open) open(href);
  else window.open(href, '_blank', 'noopener,noreferrer');
  return true;
};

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
