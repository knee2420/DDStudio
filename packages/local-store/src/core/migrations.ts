import type { Kysely } from 'kysely';

export interface StoreMigration {
  up(db: Kysely<unknown>): Promise<void>;
  down(db: Kysely<unknown>): Promise<void>;
}

/** 이름(v001_…) → 마이그레이션. 이름의 사전 순서대로 실행된다 */
export type StoreMigrations = Readonly<Record<string, StoreMigration>>;

/** 여러 조각을 한 번에. 되돌릴 때는 거꾸로 */
export const joinMigrations = (...parts: readonly StoreMigration[]): StoreMigration => ({
  async up(db) {
    for (const part of parts) await part.up(db);
  },
  async down(db) {
    for (const part of [...parts].reverse()) await part.down(db);
  },
});
