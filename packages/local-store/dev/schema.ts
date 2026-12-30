// 앱이 표를 정하는 본보기. 표 이름과 마이그레이션의 차례는 앱의 것이라 src에 두지 않는다.
import { baseTables, joinMigrations, pieceTables, recordTables, sessionMetaTables, type StoreMigrations } from '../src/node';

/** 주장, 댓글, 설정. 찾을 때 쓰는 칸만 적는다 */
export const RECORDS = { claims: ['task_id', 'uri'], comments: ['uri'], settings: [] } as const;
export const MIGRATIONS: StoreMigrations = {
  v001_initial: baseTables,
  v002_records: joinMigrations(recordTables({ claims: ['task_id', 'uri'], settings: [] }), pieceTables),
  v003_comments: recordTables({ comments: ['uri'] }),
  v004_session_meta: sessionMetaTables,
};
export const SCHEMA = { records: RECORDS, migrations: MIGRATIONS };
