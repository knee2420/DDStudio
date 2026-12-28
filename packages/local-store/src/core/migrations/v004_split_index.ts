import type { Kysely } from 'kysely';
import type { StoreMigration } from './types';
import { v003Index } from './v003_index';

/** 색인은 작업 폴더마다 따로 둔 파일로 옮겼다(openIndexStore). 파일에서 다시 만들 수 있어 옮겨 담지 않는다 */
export const v004SplitIndex: StoreMigration = {
  up: (db: Kysely<unknown>) => v003Index.down(db),
  down: (db: Kysely<unknown>) => v003Index.up(db),
};
