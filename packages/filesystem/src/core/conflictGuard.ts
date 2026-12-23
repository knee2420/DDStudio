import { FileSystemError } from './errors';

export interface WriteFileOptions {
  /** 낙관적 동시성 검사용 직전 버전 해시 */
  expectedVersion?: string;
  /** true면 대상 파일이 이미 존재할 때 ALREADY_EXISTS 에러 반환 */
  createOnly?: boolean;
}

export function checkWritePreconditions(
  exists: boolean,
  currentVersion: string | undefined,
  relPath: string,
  options: WriteFileOptions = {},
): void {
  if (options.createOnly && exists) {
    throw new FileSystemError('ALREADY_EXISTS', `파일이 이미 존재합니다: ${relPath}`, {
      path: relPath,
      currentVersion,
    });
  }

  if (options.expectedVersion !== undefined) {
    if (!exists || currentVersion !== options.expectedVersion) {
      throw new FileSystemError(
        'CONFLICT',
        `파일이 외부에서 변경되었거나 삭제되어 저장 충돌이 발생했습니다: ${relPath}`,
        { path: relPath, currentVersion },
      );
    }
  }
}
