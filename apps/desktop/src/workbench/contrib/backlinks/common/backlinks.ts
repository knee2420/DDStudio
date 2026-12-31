import { z } from 'zod';
import { defineSetting } from '../../../../platform/settings/common/settings';

export const KeepLinksSetting = defineSetting({
  key: 'links.updateOnMove',
  title: '이름을 바꾸면 링크도 고치기',
  schema: z.boolean(),
  initial: true,
});
