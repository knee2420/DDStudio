import { FileSystemError, type FileSystemErrorCode } from 'filesystem';
import type { ErrorCode } from 'contracts';
import { AppError } from '../../ipc/common/appError';

const CODES: Readonly<Record<FileSystemErrorCode, ErrorCode>> = {
  NOT_FOUND: 'not_found',
  ALREADY_EXISTS: 'conflict',
  CONFLICT: 'conflict',
  LOCKED: 'locked',
  OUT_OF_WORKSPACE: 'outside',
  INVALID_NAME: 'invalid',
  FILE_TOO_LARGE: 'too_large',
  PERMISSION_DENIED: 'denied',
  IO_ERROR: 'io_error',
};

export const toFileError = (error: unknown): AppError =>
  error instanceof FileSystemError ? new AppError(CODES[error.code], error.message, { cause: error, retryable: error.code === 'LOCKED' }) : AppError.from(error);

/** 파일을 다루다 난 실패를 스펙의 이름으로 바꾼다 */
export async function withFileErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toFileError(error);
  }
}
