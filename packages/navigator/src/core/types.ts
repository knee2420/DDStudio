/** 트리 한 줄. 무엇을 가리키는지는 Provider만 안다. */
export interface TreeItem {
  /** 트리 전체에서 하나뿐이어야 한다 */
  id: string;
  label: string;
  /** 하위 항목을 가질 수 있는지. 지금 비어 있어도 true일 수 있다 */
  isFolder: boolean;
  /** 이름 옆에 흐리게 보이는 짧은 설명 */
  detail?: string;
}

/** 이름을 바꾸거나 옮겨서 id가 달라질 때 옛 id를 새 id로 바꾸는 함수. 하위 항목의 id도 바꿔 준다. */
export type IdMap = (id: string) => string;

/**
 * 트리에 내용을 대는 쪽. null은 맨 위(루트)를 뜻한다.
 * rename·move는 있으면 켜지고 없으면 그 조작이 화면에서 빠진다.
 * 실패는 던져서 알린다. 화면은 원래 모습으로 돌아가고 문구를 보여 준다.
 */
export interface TreeProvider {
  /** 바로 아래 항목만 보일 순서대로 준다. 배열을 바로 돌려주면 기다림 없이 그린다 */
  getChildren(parentId: string | null, signal: AbortSignal): readonly TreeItem[] | Promise<readonly TreeItem[]>;
  /** 바뀐 폴더의 id를 알린다. 인자가 없으면 전체를 다시 읽는다 */
  onDidChange?(listener: (parentIds?: readonly (string | null)[]) => void): () => void;
  /** 맨 위부터 바로 위 폴더까지. reveal이 아직 읽지 않은 항목을 찾아갈 때 쓴다 */
  getAncestors?(id: string): readonly string[];

  rename?(id: string, name: string): Promise<IdMap | void>;
  /** 쓸 수 없는 이름이면 이유를, 괜찮으면 null을 준다 */
  validateName?(id: string, name: string): string | null;
  move?(ids: readonly string[], targetId: string | null): Promise<IdMap | void>;
  canMove?(ids: readonly string[], targetId: string | null): boolean;
}

export interface PaletteItem {
  id: string;
  label: string;
  detail?: string;
  /** 같은 이름끼리 묶어 제목을 붙인다 */
  group?: string;
  shortcut?: string;
  /** 보이지 않지만 검색에 걸리는 말 */
  keywords?: readonly string[];
  disabled?: boolean;
}

export interface PaletteProvider {
  /** 이 글자로 시작하면 이 Provider가 맡는다. ''는 나머지 전부 */
  prefix: string;
  placeholder?: string;
  /** query에는 prefix가 빠져 있다 */
  getItems(query: string, signal: AbortSignal): readonly PaletteItem[] | Promise<readonly PaletteItem[]>;
  run(item: PaletteItem): void | Promise<void>;
}

/** [시작, 끝). 글자 자리는 JS 문자열 기준 */
export type TextRange = readonly [start: number, end: number];

export interface SearchQuery {
  text: string;
  caseSensitive: boolean;
}

export interface SearchMatch {
  /** 1부터 센다 */
  line: number;
  text: string;
  /** text 안에서 맞은 자리 */
  ranges: readonly TextRange[];
}

/** 찾은 문서 하나. 문서, 대화, 표 어디에든 쓴다 */
export interface SearchGroup {
  id: string;
  label: string;
  detail?: string;
  matches: readonly SearchMatch[];
}

export interface SearchResult {
  groups: readonly SearchGroup[];
  /** 너무 많아 일부만 담았는지 */
  truncated?: boolean;
}

export interface SearchProvider {
  search(query: SearchQuery, signal: AbortSignal): SearchResult | Promise<SearchResult>;
}
