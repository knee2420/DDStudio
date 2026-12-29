import type { StoreMigrations } from './types';
import { v001Initial } from './v001_initial';
import { v002Workbench } from './v002_workbench';
import { v003Index } from './v003_index';
import { v004SplitIndex } from './v004_split_index';
import { v005Writing } from './v005_writing';
import { v006Ratings } from './v006_ratings';

// 앱이 번들되면 폴더를 읽어 찾을 수 없으므로 여기에 직접 적는다.
export const MIGRATIONS: StoreMigrations = {
  v001_initial: v001Initial,
  v002_workbench: v002Workbench,
  v003_index: v003Index,
  v004_split_index: v004SplitIndex,
  v005_writing: v005Writing,
  v006_ratings: v006Ratings,
};
