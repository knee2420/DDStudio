import type { WriteFileOptions } from './conflictGuard';
import type { FileSystemListener } from './watchBatcher';

export interface FileStat {
  path: string;
  name: string;
  kind: 'file' | 'directory';
  size: number;
  mtimeMs: number;
  version?: string;
}

/** 이름만 읽은 항목 */
export interface NamedEntry {
  path: string;
  name: string;
  kind: 'file' | 'directory';
}

export interface DirEntry extends NamedEntry {
  size: number;
  mtimeMs: number;
  /** 만든 때. 모르면 고친 때 */
  birthtimeMs: number;
}

export interface FileContent {
  path: string;
  content: string;
  version: string;
  mtimeMs: number;
  size: number;
}

export interface BinaryContent {
  path: string;
  data: Uint8Array;
  version: string;
  mtimeMs: number;
  size: number;
}

export interface ListDirOptions {
  recursive?: boolean;
  includeHidden?: boolean;
}

export interface FileSystemHost {
  moveToTrash?: (absPath: string) => Promise<void>;
}

export interface FileSystemProvider {
  readonly driverName: 'memory' | 'local-light' | 'local-heavy' | 'remote';
  readFile: (path: string) => Promise<FileContent>;
  readBytes: (path: string) => Promise<BinaryContent>;
  writeFile: (path: string, content: string, options?: WriteFileOptions) => Promise<FileStat>;
  writeBytes: (path: string, data: Uint8Array, options?: WriteFileOptions) => Promise<FileStat>;
  /** 크기와 날짜까지. 파일마다 한 번씩 더 읽으므로, 필요 없으면 `listNames`를 쓴다 */
  listDir: (dirPath?: string, options?: ListDirOptions) => Promise<DirEntry[]>;
  /** 이름과 종류만. 항목은 `listDir`과 같고 훨씬 빠르다 */
  listNames: (dirPath?: string, options?: ListDirOptions) => Promise<NamedEntry[]>;
  /** 목록에 보일 항목 하나. 폴더를 통째로 읽지 않는다. 없거나, 목록에서 빼는 것이거나, 대소문자가 다르면 null */
  find: (path: string) => Promise<NamedEntry | null>;
  stat: (path: string) => Promise<FileStat>;
  exists: (path: string) => Promise<boolean>;
  mkdir: (dirPath: string) => Promise<void>;
  rename: (oldPath: string, newPath: string) => Promise<void>;
  copy: (fromPath: string, toPath: string) => Promise<void>;
  moveToTrash: (path: string) => Promise<void>;
  glob: (patterns: string | string[]) => Promise<string[]>;
  watch: (pattern: string | null, listener: FileSystemListener) => () => void;
  dispose: () => Promise<void>;
}

export interface ProviderRegistry {
  register: (name: string, provider: FileSystemProvider) => void;
  get: (name: string) => FileSystemProvider | undefined;
  list: () => string[];
}

export function createProviderRegistry(initial: Record<string, FileSystemProvider> = {}): ProviderRegistry {
  const map = new Map<string, FileSystemProvider>(Object.entries(initial));
  return {
    register(name, provider) {
      map.set(name, provider);
    },
    get(name) {
      return map.get(name);
    },
    list() {
      return Array.from(map.keys());
    },
  };
}
