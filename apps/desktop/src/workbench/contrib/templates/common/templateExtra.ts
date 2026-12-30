import { defineTemplateExtra } from 'template-engine';
import { z } from 'zod';

/** 틀에 우리가 더하는 칸: 어디서 온 틀인지, 에이전트가 읽는 지침과 기준, 영역 메모 */
export const templateExtra = (source: 'builtin' | 'workspace') =>
  defineTemplateExtra({
    shape: {
      /** 지침 파일의 자리 */
      guide: z.string().nullable().default(null),
      /** 다 됐는지의 기준 */
      criteria: z.array(z.string()).default([]),
      /** 만든 뒤 제목마다 달아 둘 메모 */
      sectionNotes: z.array(z.strictObject({ heading: z.string().min(1), note: z.string().min(1) })).default([]),
    },
    read: ({ guide, criteria, sectionNotes }, textOf) => ({ source, criteria, sectionNotes, guide: guide === null ? '' : (textOf(guide) ?? '') }),
  });
