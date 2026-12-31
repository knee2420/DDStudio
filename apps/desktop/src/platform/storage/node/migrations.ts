import { baseTables, joinMigrations, pieceTables, recordTables, sessionMetaTables, sql, type StoreMigration, type StoreMigrations } from 'local-store/node';

// 이미 사람들의 컴퓨터에 있는 DB가 이 이름과 차례로 만들어졌다. 고치지 않고, 바꿀 것이 있으면 다음 번호를 더한다.

/** 작업 폴더의 파일에서 뽑아 두던 색인. 이제는 작업 폴더마다 따로 둔 파일에 있다(IIndexStorageService) */
const fileIndex: StoreMigration = {
  async up(db) {
    await db.schema
      .createTable('index_files')
      .addColumn('row', 'integer', (c) => c.primaryKey().autoIncrement())
      .addColumn('workspace_id', 'text', (c) => c.notNull())
      .addColumn('path', 'text', (c) => c.notNull())
      .addColumn('body_json', 'text', (c) => c.notNull())
      .addUniqueConstraint('uq_index_files_workspace_path', ['workspace_id', 'path'])
      .execute();
    // 조각만 담고 본문은 담지 않는다. 자르는 일은 넣는 쪽이 하므로 여기서는 빈칸으로만 나눈다
    await sql`create virtual table index_terms using fts5(terms, content='', contentless_delete=1, detail='none', tokenize='ascii')`.execute(db);
  },

  async down(db) {
    for (const table of ['index_terms', 'index_files']) await db.schema.dropTable(table).execute();
  },
};

export const MIGRATIONS: StoreMigrations = {
  v001_initial: baseTables,
  v002_workbench: joinMigrations(
    recordTables({
      runs: ['conversation_id', 'status'],
      asks: ['task_id', 'kind'],
      activities: ['task_id'],
      snapshots: ['task_id', 'uri'],
      reviews: ['uri'],
      evaluations: ['task_id'],
      sources: ['uri', 'content_hash'],
      searches: ['task_id', 'claim_id'],
      viewings: ['task_id', 'source_id'],
      mark_sets: ['task_id'],
      marks: ['mark_set_id', 'source_id'],
      links: ['from_id', 'to_id'],
      cards: ['source_id'],
      claims: ['task_id', 'uri'],
      verdicts: ['claim_id'],
      settings: [],
    }),
    pieceTables,
  ),
  v003_index: fileIndex,
  /** 파일에서 다시 만들 수 있어 옮겨 담지 않는다 */
  v004_split_index: { up: (db) => fileIndex.down(db), down: (db) => fileIndex.up(db) },
  /** 댓글, 인용, 문서마다 모아 둔 자료, 메모, 문서와 이어진 아웃라인, 검토, 요약 */
  v005_writing: recordTables({
    comments: ['uri'],
    citations: ['source_id'],
    document_sources: ['uri', 'source_id'],
    notes: ['uri'],
    mirrors: ['outline_uri', 'document_uri'],
    checks: ['uri'],
    summaries: ['source_id'],
  }),
  /** 답에 매긴 좋아요와 아쉬움 */
  v006_ratings: recordTables({ ratings: ['conversation_id'] }),
  /** 뒤에서 도는 일과, 따로 읽는 큰 결과 */
  v007_background: recordTables({ background_jobs: [], background_results: ['job_id'] }),
  /** 웹 사이트를 읽어도 된다는 허락 */
  v008_web_grants: recordTables({ web_grants: ['site'] }),
  /** 세션 소유자(owner_id='local'), 종류(kind), 부모 계층, 고정·보관·미확인 상태 */
  v009_session_meta: sessionMetaTables,
  /** 시킨 일마다 사람이 승인하고 되돌린 것 */
  v010_job_outcomes: recordTables({ job_outcomes: [] }),
  /** 작업마다 화면 위에 짚은 표시와 on/off/done 상태 */
  v011_screen_marks: recordTables({ screen_marks: [] }),
  /** 승인하면 작업 폴더에 넣을 그림 */
  v012_staged_images: recordTables({ staged_images: ['uri'] }),
  /** 승인하면 작업 폴더에 반영할 파일 변경 */
  v013_pending_changes: recordTables({ pending_changes: ['uri'] }),
};
