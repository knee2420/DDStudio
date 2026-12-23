export type LocalStoreErrorCode =
  | 'MIGRATION_FAILED'
  | 'SCHEMA_MISMATCH'
  | 'CONSTRAINT_VIOLATION'
  | 'SECRET_UNAVAILABLE'
  | 'BACKUP_FAILED'
  | 'RESTORE_FAILED'
  | 'IO_ERROR';

export interface LocalStoreErrorOptions {
  /** MIGRATION_FAILED: 실패한 마이그레이션, SCHEMA_MISMATCH: 이 앱이 모르는 마이그레이션 */
  migration?: string;
  cause?: unknown;
}

export class LocalStoreError extends Error {
  readonly code: LocalStoreErrorCode;
  readonly migration?: string;

  constructor(code: LocalStoreErrorCode, message: string, options: LocalStoreErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'LocalStoreError';
    this.code = code;
    this.migration = options.migration;
  }
}
