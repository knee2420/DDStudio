import { BlockNoteEditor, type BlockNoteEditorOptions, type BlockSpecs, type ExtensionFactoryInstance, type InlineContentSpec, type InlineContentSpecs, type StyleSpecs } from '@blocknote/core';
import type { AnyExtension, CanCommands, ChainedCommands, JSONContent, SingleCommands } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { CollaborationSession } from './collaborationSession';
import type { StorageRules } from './markdown/blockShape';
import type { DocumentMarkdown } from './markdown/DocumentMarkdown';
import type { MarkdownSyntax } from './markdownSyntax';
import type { MessageKey } from './messageKey';
import type { EditorServices } from './services';

// 편집기, 기능 묶음, 메뉴 항목은 서로를 가리켜서 한 파일에 둔다

/**
 * BlockNote 편집기에 Markdown 저장과 우리 명령을 더한 것. 사람의 화면과 화면 없는 에이전트가 같이 쓴다.
 * 블록 단위로는 BlockNote의 API(`document`, `updateBlock`, `insertBlocks` …)를, 글자 단위로는 `commands`를 쓴다.
 */
export class DocumentEditor extends BlockNoteEditor<any, any, any> {
  readonly services: EditorServices;
  /** 켜 둔 기능 */
  readonly contributions: readonly Contribution[];
  /** 문서 안에 넣은 문서를 띄울 때 켤 기능. 너무 깊어지면 null */
  readonly nested: readonly Contribution[] | null;
  readonly menuItems: readonly MenuItem[];
  readonly markdown: DocumentMarkdown;
  readonly participant: CollaborationSession['user'] | null;

  constructor(options: Partial<BlockNoteEditorOptions<any, any, any>>, contributions: readonly Contribution[], markdown: DocumentMarkdown, participant: CollaborationSession['user'] | null) {
    super(options);
    const find = <Key extends keyof Contribution>(key: Key) => contributions.find((contribution) => contribution[key] !== undefined)?.[key];
    this.services = find('services') ?? {};
    this.contributions = contributions;
    this.nested = find('nested') ?? null;
    this.menuItems = contributions.flatMap(({ menuItems = [] }) => menuItems);
    this.markdown = markdown;
    this.participant = participant;
  }

  /** 글자 단위 명령 (Tiptap). 우리 기능의 명령도 여기에 있다 */
  get commands(): SingleCommands {
    return this._tiptapEditor.commands;
  }

  chain(): ChainedCommands {
    return this._tiptapEditor.chain();
  }

  can(): CanCommands {
    return this._tiptapEditor.can();
  }

  get state(): EditorState {
    return this._tiptapEditor.state;
  }

  get view(): EditorView {
    return this._tiptapEditor.view;
  }

  getJSON(): JSONContent {
    return this._tiptapEditor.getJSON();
  }

  getText(): string {
    return this._tiptapEditor.getText();
  }

  /** 지금 문서를 Markdown으로 */
  getMarkdown(): string {
    return this.markdown.serialize(this.getJSON());
  }

  destroy(): void {
    this._tiptapEditor.destroy();
  }
}

/**
 * 기능 하나가 편집기에 더하는 것. contrib 폴더마다 `common/contribution.ts`에 하나씩 둔다.
 * 화면 편집기와 화면 없는 편집기(에이전트)가 같은 묶음을 쓴다. 등록하는 곳은 editor.all.ts다.
 */
export interface Contribution {
  /** contrib 폴더 이름. 화면 쪽 묶음은 뒤에 View를 붙인다 */
  name: string;
  /** 블록. 화면 쪽 묶음이 같은 이름으로 넣으면 그 화면으로 바뀐다 */
  blocks?: BlockSpecs;
  /** 문장 안에 들어가는 것 */
  inlineContents?: Record<string, InlineContentSpec<any> | InlineContentSpecs[string]>;
  /** 글자 서식 */
  styles?: StyleSpecs;
  /** 명령, 단축키, 입력 규칙, 플러그인 */
  extensions?: ExtensionFactoryInstance[];
  /** 저장 표기. Tiptap 확장의 이름과 Markdown 규칙만 쓴다 */
  storage?: AnyExtension[];
  /** 편집기의 블록과 저장 표기의 모양이 다를 때 옮기는 법 */
  storageRules?: StorageRules;
  /** 이 기능이 정한 저장 표기의 약속. 표준 Markdown이면 적지 않는다 */
  syntax?: readonly MarkdownSyntax[];
  /** / 메뉴, 블록 메뉴, 선택 메뉴에 나오는 항목 */
  menuItems?: MenuItem[];
  /** 앱이 편집기에 넣어 주는 기능. contribExtensions(services)가 넣는다 */
  services?: EditorServices;
  /** 문서 안에 넣은 문서를 띄울 때 켤 기능. 너무 깊어지면 null */
  nested?: readonly Contribution[] | null;
}

/** 우리 기능이 BlockNote의 메뉴에 더하는 항목. 기본 블록의 항목은 BlockNote가 갖고 있다 */
export interface MenuItem {
  id: string;
  /** / 메뉴의 묶음. action은 지금 블록에 하는 일이다 */
  group: 'text' | 'list' | 'media' | 'layout' | 'inline' | 'action';
  label: MessageKey;
  /** 이름 앞에 보일 짧은 글자 */
  icon: string;
  /** 이름 말고도 찾을 수 있는 말 */
  keywords: string[];
  run: (editor: DocumentEditor) => void;
  /** 지금 블록을 바꿀 블록의 종류. 적으면 블록 전환 메뉴에도 나온다. 감싸기처럼 종류만 바꿔서 안 되는 일은 함수로 적는다. 커서를 그 블록에 두고 부른다 */
  turnInto?: string | ((editor: DocumentEditor) => void);
  /** / 메뉴에 BlockNote의 항목이 이미 있으면 true */
  isInSlashMenu?: boolean;
  /** 앱이 넣어 준 기능이 있어야 하는 일이면, 지금 보일지 */
  isShown?: (editor: DocumentEditor) => boolean;
  /** 고른 글자에도 할 수 있으면 true. 글자를 고르면 뜨는 메뉴에도 나온다 */
  onText?: boolean;
  /** 블록에 하는 일이면 true. 블록 손잡이(⋮⋮)의 메뉴에도 나온다 */
  onBlock?: boolean;
}
