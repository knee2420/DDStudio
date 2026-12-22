import { createTableBlockSpec } from '@blocknote/core';
import type { Contribution } from '../../../common/DocumentEditor';
import { readTable, tableStorage, writeTable } from './Table';

/** 표 */
export const table: Contribution = {
  name: 'table',
  blocks: { table: createTableBlockSpec() },
  storage: tableStorage,
  storageRules: { read: { table: readTable }, write: { table: writeTable } },
};
