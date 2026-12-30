import type {
  BlockRule,
  Contribution,
  InsertFootnoteMarkdownOptions,
  MarkdownBlock,
  MarkdownReading,
  MarkdownSyntax,
  PropertyValue,
  SyntaxReference,
  TableChange,
} from 'editor-blocknote';
import { toDisposable, type IDisposable } from '../../base/common/lifecycle';
import { AppError } from '../../platform/ipc/common/appError';

export interface MarkdownEngine {
  readonly syntax: readonly MarkdownSyntax[];
  /** 읽은 블록의 이름마다 다루는 규칙 */
  readonly blockRules: ReadonlyMap<string, BlockRule>;
  readonly knownNotations: { readonly containers: readonly string[]; readonly tags: readonly string[] };
  readBlocks(markdown: string): MarkdownBlock[];
  /** 화면에 보이는 글과, 글이 아닌 표기(태그, 링크, 수식)의 자리 */
  readNotations(markdown: string): MarkdownReading;
  /** 문서나 태그를 가리키는 표기를 문서를 열지 않고 훑는 규칙 */
  referencePatterns(to: SyntaxReference['to']): readonly RegExp[];
  insertFootnote(markdown: string, options: Omit<InsertFootnoteMarkdownOptions, 'extensions'>): string;
  editTable(tableMarkdown: string, changes: readonly TableChange[]): string;
  writeFrontmatter(markdown: string, changes: Record<string, PropertyValue | undefined>): string;
}

export interface MarkdownEngineModule {
  contribExtensions: () => Contribution[];
  markdownSyntax: readonly MarkdownSyntax[];
  extractKnownNotations: (all: readonly MarkdownSyntax[]) => { containers: readonly string[]; tags: readonly string[] };
  documentBlockRules: (extensions: readonly Contribution[]) => ReadonlyMap<string, BlockRule>;
  readDocumentBlocks: (markdown: string, extensions?: readonly Contribution[]) => MarkdownBlock[];
  readDocumentNotations: (markdown: string, extensions?: readonly Contribution[], blocks?: readonly MarkdownBlock[]) => MarkdownReading;
  referencePatterns: (all: readonly MarkdownSyntax[], to: SyntaxReference['to']) => RegExp[];
  insertFootnoteInMarkdown: (markdown: string, options: InsertFootnoteMarkdownOptions) => string;
  editTableInMarkdown: (tableMarkdown: string, changes: readonly TableChange[], extensions?: readonly Contribution[]) => string;
  writeFrontmatter: (markdown: string, changes: Record<string, PropertyValue | undefined>) => string;
}

/** 엔진을 한 번 부른 것. 글은 넘기지 않고 크기만 알린다 */
export interface EngineCall {
  operation: 'read' | 'notations' | 'footnote' | 'table' | 'properties';
  durationMs: number;
  /** 받은 글자 수 */
  chars: number;
  /** 읽어 낸 블록 수. 읽기가 아니면 없다 */
  blocks?: number;
}
let watcher: ((call: EngineCall) => void) | null = null;
/** 엔진을 부를 때마다 듣는다. 듣는 곳이 없으면 재지 않는다 */
export function watchMarkdownEngine(watch: (call: EngineCall) => void): IDisposable {
  watcher = watch;
  return toDisposable(() => {
    if (watcher === watch) watcher = null;
  });
}
function timed<T>(operation: EngineCall['operation'], chars: number, work: () => T, blocksOf?: (result: T) => number): T {
  const watch = watcher;
  if (!watch) return work();
  const startedAt = performance.now();
  let blocks: number | undefined;
  try {
    const result = work();
    blocks = blocksOf?.(result);
    return result;
  } finally {
    // 실패한 것도 시간은 썼다
    watch({ operation, durationMs: performance.now() - startedAt, chars, ...(blocks !== undefined && { blocks }) });
  }
}

let registered: MarkdownEngine | null = null;
let loading: Promise<MarkdownEngine> | null = null;

/** `editor-blocknote` 모듈에서 단일 헤드리스 엔진 어댑터를 조립한다 */
export function createMarkdownEngineFromModule(mod: MarkdownEngineModule): MarkdownEngine {
  const extensions = mod.contribExtensions();
  const knownNotations = mod.extractKnownNotations(mod.markdownSyntax);
  const readBlocks = (markdown: string) => timed('read', markdown.length, () => mod.readDocumentBlocks(markdown, extensions), (blocks) => blocks.length);
  // 화면은 같은 글의 블록과 표기를 잇달아 묻는다
  let last: { markdown: string; blocks: MarkdownBlock[] } | null = null;
  let reading: { markdown: string; result: MarkdownReading } | null = null;
  return {
    syntax: mod.markdownSyntax,
    blockRules: mod.documentBlockRules(extensions),
    knownNotations,
    readBlocks(markdown) {
      if (last?.markdown !== markdown) last = { markdown, blocks: readBlocks(markdown) };
      return last.blocks;
    },
    readNotations(markdown) {
      if (reading?.markdown !== markdown) {
        const blocks = last?.markdown === markdown ? last.blocks : undefined;
        reading = { markdown, result: timed('notations', markdown.length, () => mod.readDocumentNotations(markdown, extensions, blocks)) };
      }
      return reading.result;
    },
    referencePatterns: (to) => mod.referencePatterns(mod.markdownSyntax, to),
    insertFootnote: (markdown, options) => timed('footnote', markdown.length, () => mod.insertFootnoteInMarkdown(markdown, { ...options, extensions })),
    editTable: (tableMarkdown, changes) => timed('table', tableMarkdown.length, () => mod.editTableInMarkdown(tableMarkdown, changes, extensions)),
    writeFrontmatter: (markdown, changes) => timed('properties', markdown.length, () => mod.writeFrontmatter(markdown, changes)),
  };
}

/** 이미 불러온 편집기(브라우저 `blockEditor.tsx` 등)에서 엔진을 즉시 등록한다 */
export function registerMarkdownEngine(engine: MarkdownEngine): void {
  registered = engine;
}

/**
 * `editor-blocknote` 헤드리스 엔진을 지연 로드(dynamic import)해 등록한다.
 * `.dependency-cruiser.cjs`의 `app-editor-loads-late` 규칙을 지키면서
 * Node 호스트와 에이전트 도구가 실제 편집기 엔진을 그대로 쓰게 한다.
 */
export function ensureMarkdownEngine(): Promise<MarkdownEngine> {
  if (registered) return Promise.resolve(registered);
  if (!loading) {
    loading = import('editor-blocknote').then((mod) => {
      const engine = createMarkdownEngineFromModule(mod);
      registered = engine;
      return engine;
    });
  }
  return loading;
}

/** 이미 등록된 엔진이 있으면 동기 반환, 없으면 null */
export function getMarkdownEngine(): MarkdownEngine | null {
  return registered;
}

/** 등록된 엔진을 동기 반환한다. 준비 전이면 명확한 오류를 낸다 */
export function requireMarkdownEngine(): MarkdownEngine {
  if (!registered) {
    throw new AppError('invalid', '마크다운 편집기 엔진이 아직 준비되지 않았습니다');
  }
  return registered;
}
