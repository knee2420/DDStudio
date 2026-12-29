import { z } from 'zod';
import { defineSetting } from '../../../../platform/settings/common/settings';

/** 붙여 넣은 파일을 둘 곳. 기본은 문서와 같은 폴더(`./`) */
export const ATTACHMENT_FOLDERS = { beside: './', under: './attachments', folder: 'attachments', root: '/' } as const;
export const AttachmentSetting = defineSetting({
  key: 'files.attachments',
  title: '붙여 넣은 파일을 둘 곳',
  schema: z.enum(['beside', 'under', 'folder', 'root']),
  initial: 'beside' as keyof typeof ATTACHMENT_FOLDERS,
});
