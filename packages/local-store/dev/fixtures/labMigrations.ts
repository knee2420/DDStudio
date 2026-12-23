import { sql, type Kysely } from 'kysely';
import { MIGRATIONS } from '../../src/core/migrations';
import type { StoreMigration, StoreMigrations } from '../../src/core/migrations/types';
import type { LabScenario } from '../sandboxContract';

// 아직 없는 v2를 흉내 내는 마이그레이션. 시뮬레이터와 테스트만 쓰고 앱에는 들어가지 않는다.
const V1: StoreMigrations = { v001_initial: MIGRATIONS.v001_initial! };
const noDown = async () => {
  throw new Error('시뮬레이션용 마이그레이션은 되돌리지 않는다');
};

/** sessions를 새로 만들어 옮긴다. 외래 키가 켜져 있으면 drop할 때 messages가 함께 지워지는 까다로운 경우다. */
async function rebuildSessionsWithPinned(db: Kysely<unknown>): Promise<void> {
  await sql`create table sessions_new (
    id text primary key not null, title text not null, workspace_path text,
    created_at integer not null, updated_at integer not null, pinned integer not null default 0
  )`.execute(db);
  await sql`insert into sessions_new (id, title, workspace_path, created_at, updated_at)
    select id, title, workspace_path, created_at, updated_at from sessions`.execute(db);
  await sql`drop table sessions`.execute(db);
  await sql`alter table sessions_new rename to sessions`.execute(db);
  await sql`create index idx_sessions_updated on sessions (updated_at)`.execute(db);
}

const V2: Record<LabScenario, StoreMigration> = {
  success: { up: rebuildSessionsWithPinned, down: noDown },
  throws: {
    async up(db) {
      await rebuildSessionsWithPinned(db);
      throw new Error('시뮬레이션: 테이블을 바꾼 뒤 실패');
    },
    down: noDown,
  },
  'breaks-foreign-key': {
    async up(db) {
      await sql`delete from sessions`.execute(db);
    },
    down: noDown,
  },
};

export const LAB_V1 = V1;
export const labV2 = (scenario: LabScenario): StoreMigrations => ({ ...V1, v002_lab: V2[scenario] });
