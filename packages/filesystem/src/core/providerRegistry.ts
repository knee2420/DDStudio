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

export interface DirEntry {
  path: string;
  name: string;
  kind: 'file' | 'directory';
  size: number;
  mtimeMs: number;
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
  listDir: (dirPath?: string, options?: ListDirOptions) => Promise<DirEntry[]>;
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
