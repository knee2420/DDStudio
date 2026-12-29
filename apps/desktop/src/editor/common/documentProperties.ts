import { z } from 'zod';
import { defineSetting } from '../../platform/settings/common/settings';

/** 문서(uri)별 마지막 속성 접힘 상태 */
export const DocumentPropertiesCollapsedSetting = defineSetting({
  key: 'document.propertiesCollapsed',
  title: '문서별 속성 접힘',
  schema: z.record(z.string(), z.boolean()),
  initial: {} as Record<string, boolean>,
});
