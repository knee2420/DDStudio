import { z } from 'zod';
import { defineRequest } from '../../ipc/common/ipc';

/** 작업 폴더마다 쌓는 기록 하나의 계약 셋. 화면은 모두 받아 두고, 바뀐 것만 보낸다 */
export function defineRecords<S extends z.ZodType>(name: string, schema: S) {
  return {
    schema,
    list: defineRequest(`workbench.${name}.list`, {}, { records: z.array(schema) }),
    save: defineRequest(`workbench.${name}.save`, { records: z.array(schema).min(1) }),
    remove: defineRequest(`workbench.${name}.remove`, { ids: z.array(z.string().min(1)).min(1) }),
  };
}
export type RecordContracts<S extends z.ZodType> = ReturnType<typeof defineRecords<S>>;
