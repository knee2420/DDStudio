export { FileSystemError, type FileSystemErrorCode, type FileSystemErrorOptions } from './core/errors';
export { checkWritePreconditions, type WriteFileOptions } from './core/conflictGuard';
export {
  baseName,
  canonicalPathKey,
  isTempArtifactPath,
  matchGlob,
  normalizeWorkspacePath,
  parentDir,
} from './core/pathGuard';
export {
  createProviderRegistry,
  type BinaryContent,
  type DirEntry,
  type NamedEntry,
  type FileContent,
  type FileStat,
  type FileSystemHost,
  type FileSystemProvider,
  type ListDirOptions,
  type ProviderRegistry,
} from './core/providerRegistry';
export { decodeUtf8, encodeUtf8, sha256Hex } from './core/sha256';
export {
  WatchBatcher,
  type FileSystemEvent,
  type FileSystemListener,
  type WatchBatcherOptions,
  type WatchEventKind,
  type WatchEventSource,
} from './core/watchBatcher';
export { WriteQueue } from './core/writeQueue';
export { createMemoryProvider, type MemoryProviderOptions } from './adapter/memoryProvider';
