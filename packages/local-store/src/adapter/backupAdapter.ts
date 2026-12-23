import Database from 'better-sqlite3';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { LocalStoreError } from '../core/errors';

export function checkIntegrity(db: Database.Database): string[] {
  const rows = db.pragma('integrity_check') as { integrity_check: string }[];
  return rows.map((r) => r.integrity_check).filter((m) => m !== 'ok');
}

/** 백업을 만들고 다시 열어 검사한다. 검사에 걸린 파일은 남기지 않는다. */
export async function createBackup(db: Database.Database, backupDir: string, label: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join(backupDir, `store-${stamp}-${label}.db`);
  try {
    mkdirSync(backupDir, { recursive: true });
    await db.backup(file);
    const copy = new Database(file, { readonly: true, fileMustExist: true });
    try {
      const problems = checkIntegrity(copy);
      if (problems.length > 0) throw new Error(`백업 무결성 검사 실패: ${problems.join('; ')}`);
    } finally {
      copy.close();
    }
    return file;
  } catch (error) {
    rmSync(file, { force: true });
    throw new LocalStoreError('BACKUP_FAILED', `백업을 만들지 못했습니다: ${(error as Error).message}`, { cause: error });
  }
}
