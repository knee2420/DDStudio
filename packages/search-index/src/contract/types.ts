// 경로는 색인하는 폴더의 맨 위에서 시작하고, 구분 글자는 언제나 '/'이다.

/** 다른 파일을 가리키는 글. start와 end는 target이 적힌 자리다 */
export interface FoundLink {
  /** 적힌 그대로 */
  target: string;
  start: number;
  end: number;
}
/** 글에 적힌 태그. start와 end는 이름이 적힌 자리다 */
export interface FoundTag {
  tag: string;
  start: number;
  end: number;
}
export interface FoundHeading {
  text: string;
  level: number;
  start: number;
}
/** 글 하나에서 뽑아 둔 것 */
export interface Extracted {
  links: readonly FoundLink[];
  headings: readonly FoundHeading[];
  /** '#' 없이, 적힌 그대로 */
  tags: readonly string[];
}
/** 태그의 자리는 줄을 보일 때만 쓰고 담아 두지 않는다 */
export type Extractor = (text: string) => Extracted & { tagPlaces?: readonly FoundTag[] };

export interface IndexedFile {
  path: string;
  /** 파일이 바뀌면 달라지는 글. 고친 때와 크기면 된다 */
  stamp: string;
}
export interface IndexRecord extends IndexedFile, Extracted {}

/** 색인할 파일을 대 주는 쪽 */
export interface IndexFiles {
  /** path 자신이나 그 안의 모든 파일. 없으면 빈 배열, ''이면 전부 */
  list(path: string): Promise<readonly IndexedFile[]>;
  /** 담을 글이 없으면(너무 큰 파일) null. 잠겨 있는 것처럼 나중에 될 일이면 던진다 */
  read(path: string): Promise<string | null>;
}

/** 색인을 담아 두는 쪽. 지워져도 파일에서 다시 만든다 */
export interface IndexStore {
  load(): Promise<readonly IndexRecord[]>;
  /** 같은 경로의 것은 바꾼다 */
  put(entries: readonly { record: IndexRecord; terms: readonly string[] }[]): Promise<void>;
  remove(paths: readonly string[]): Promise<void>;
  /** 조각이 모두 든 파일의 경로 */
  find(terms: readonly string[]): Promise<readonly string[]>;
}

/** 링크에 적힌 글과 파일을 잇는 규칙. 제품마다 달라 밖에서 넣는다 */
export interface LinkResolver {
  /** from에 적힌 target이 가리키는 파일. 없으면 null */
  resolve(target: string, from: string): string | null;
  /** from에서 path를 가리키는 글. was는 고치기 전의 것으로, 적던 모양을 따를 때 본다 */
  write(path: string, from: string, was: { target: string; path: string; from: string }): string;
}
export type CreateLinkResolver = (paths: readonly string[]) => LinkResolver;
export interface LinkKeys {
  ofTarget(target: string): string;
  ofPath(path: string): string;
}

export interface SearchIndexOptions {
  files: IndexFiles;
  store: IndexStore;
  /** 글이 든 파일이 아니면 null. 이름만 알아 둔다 */
  extractorFor(path: string): Extractor | null;
  createResolver: CreateLinkResolver;
  /**
   * 링크에 적힌 글과 파일의 이름 열쇠. 글이 어떤 파일을 가리킬 수 있으면 둘의 열쇠가 같아야 한다(열쇠가 같다고 꼭 이어지는 것은 아니다).
   * 주면 이름이 바뀔 때 같은 열쇠의 링크만 다시 잇고, 없으면 모두 다시 잇는다
   */
  linkKeys?: LinkKeys;
  /** 뽑는 법이 바뀌면 올린다. 다르면 모두 다시 뽑는다 */
  version: string;
  /** 파일 하나를 뽑지 못했다. 그 파일은 찾을 때 직접 읽는다 */
  onError?(error: unknown): void;
}

export interface IndexStatus {
  phase: 'indexing' | 'ready';
  done: number;
  total: number;
}

export interface TextQuery {
  text: string;
  matchCase: boolean;
  /** 찾은 자리의 수가 이만큼이면 멈춘다 */
  limit: number;
  /** 볼 파일만 고른다. 비우면 전부 */
  accepts?: (path: string) => boolean;
  /** 파일 대신 볼 글. 아직 저장하지 않은 것을 넣는다 */
  texts?: ReadonlyMap<string, string>;
}
export interface LineMatch {
  /** 1부터 */
  line: number;
  /** 아주 긴 줄은 찾은 자리 둘레만 */
  text: string;
  ranges: [start: number, end: number][];
}
export interface TextResult {
  groups: { path: string; matches: LineMatch[] }[];
  truncated: boolean;
}

/** 기다릴지 고른다 */
export interface AskOptions {
  /**
   * true면 색인이 덜 되었어도 지금까지 뽑은 것으로 바로 답한다. 화면에 보일 때만 쓴다.
   * 더 찾거나 다 되면 onDidChangeLinks로 알리므로 그때 다시 묻는다. 비우면 끝날 때까지 기다린다
   */
  partial?: boolean;
}

/** 링크 하나가 적힌 자리 */
export interface LinkPlace extends LineMatch {
  /** 링크가 든 제목 */
  heading: string | null;
}
export interface Backlinks {
  /** 이 파일을 이은 파일 */
  path: string;
  places: LinkPlace[];
}
export interface OutgoingLink {
  target: string;
  /** 없는 파일이면 null */
  path: string | null;
}

/** 이름을 바꾸거나 옮길 때 함께 고칠 파일 하나 */
export interface LinkRewrite {
  /** 옮긴 뒤의 경로 */
  path: string;
  /** 적힌 글 → 새로 적을 글 */
  replace: ReadonlyMap<string, string>;
  count: number;
}
export interface PathMove {
  from: string;
  to: string;
}

export interface SearchIndex {
  readonly status: IndexStatus;
  onDidChange(listener: (status: IndexStatus) => void): () => void;
  /** 링크가 달라졌을 수 있을 때 */
  onDidChangeLinks(listener: () => void): () => void;
  /** 담아 둔 것을 읽고, 그사이 바뀐 파일만 다시 뽑는다. 한 번만 부른다 */
  open(): Promise<void>;
  /** 바뀐 파일이나 폴더를 다시 본다. 비우면 전부 */
  refresh(paths?: readonly string[]): Promise<void>;
  /** 색인이 덜 되었어도 빠뜨리지 않는다. 아직 뽑지 못한 파일은 직접 읽는다 */
  search(query: TextQuery, signal?: AbortSignal): Promise<TextResult>;
  /**
   * 사람이 찾기 칸에 적은 말. 낱말은 모두 든 글만, `-뺄말`, `"그대로"`, `tag:`, `path:`, `file:`을 읽는다
   */
  query(query: TextQuery, signal?: AbortSignal): Promise<TextResult>;
  /** 쓰인 태그와 쓰인 글의 수. 많이 쓴 것부터 */
  tags(options?: AskOptions): Promise<{ tag: string; count: number }[]>;
  backlinks(path: string, options?: AskOptions & Pick<TextQuery, 'texts'>): Promise<Backlinks[]>;
  /** text를 주면 파일 대신 그 글에서. 아직 뽑지 못한 파일은 partial이어도 직접 읽어 빠뜨리지 않는다 */
  links(path: string, options?: AskOptions & { text?: string }): Promise<OutgoingLink[]>;
  /** 있는 파일끼리 이어진 것 모두 */
  allLinks(options?: AskOptions): Promise<{ from: string; to: string }[]>;
  /** 없는 파일을 가리키는 링크 */
  brokenLinks(options?: AskOptions): Promise<{ path: string; targets: string[] }[]>;
  /** 태그가 붙은 파일. 아래 태그(`일/회의`)까지 본다 */
  tagged(tag: string): Promise<string[]>;
  /** 하나라도 빠지면 링크가 끊기므로 언제나 색인이 끝난 뒤에 답한다 */
  planMove(moves: readonly PathMove[]): Promise<LinkRewrite[]>;
  dispose(): void;
}
