import type { Kysely } from 'kysely';

export interface StoreMigration {
  up(db: Kysely<unknown>): Promise<void>;
  down(db: Kysely<unknown>): Promise<void>;
}

/** 이름(v001_…) → 마이그레이션. 이름의 사전 순서대로 실행된다 */
export type StoreMigrations = Readonly<Record<string, StoreMigration>>;
