export type FileSystemErrorCode =
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'CONFLICT'
  | 'LOCKED'
  | 'OUT_OF_WORKSPACE'
  | 'INVALID_NAME'
  | 'FILE_TOO_LARGE'
  | 'PERMISSION_DENIED'
  | 'IO_ERROR';

export interface FileSystemErrorOptions {
  path?: string;
  currentVersion?: string;
  cause?: unknown;
}

export class FileSystemError extends Error {
  readonly code: FileSystemErrorCode;
  readonly path?: string;
  readonly currentVersion?: string;

  constructor(code: FileSystemErrorCode, message: string, options: FileSystemErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'FileSystemError';
    this.code = code;
    this.path = options.path;
    this.currentVersion = options.currentVersion;
  }
}
