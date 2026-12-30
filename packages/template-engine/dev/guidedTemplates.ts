// 앱이 틀에 작성 지침과 기준을 더하는 본보기
import { z } from 'zod';
import { defineTemplateExtra } from '../src/index';

export const guided = defineTemplateExtra({
  shape: {
    /** 지침 파일의 자리 */
    guide: z.string().nullable().default(null),
    /** 다 됐는지의 기준 */
    criteria: z.array(z.string()).default([]),
    /** 만든 뒤 제목마다 달아 둘 메모 */
    sectionNotes: z.array(z.strictObject({ heading: z.string().min(1), note: z.string().min(1) })).default([]),
  },
  read: ({ guide, criteria, sectionNotes }, textOf) => ({ criteria, sectionNotes, guide: guide === null ? '' : (textOf(guide) ?? '') }),
});
