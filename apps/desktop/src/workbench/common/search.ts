import { defineCommand } from '../../platform/commands/common/commands';

/** 폴더 전체에서 찾는 칸을 연다. text를 주면 그 말로 바로 찾는다 */
export const FindInFiles = defineCommand<{ text: string } | void>('search.show');
