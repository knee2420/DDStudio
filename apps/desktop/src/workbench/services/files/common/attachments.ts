import { z } from 'zod';
import { defineSetting } from '../../../../platform/settings/common/settings';

/** 붙여 넣은 파일을 둘 곳. 값은 옵시디언의 첨부 폴더와 같은 표기, null이면 옵시디언의 설정을 따른다 */
export const ATTACHMENT_FOLDERS = { obsidian: null, root: '/', folder: 'attachments', beside: './', under: './attachments' } as const;
export const AttachmentSetting = defineSetting({ key: 'files.attachments', title: '붙여 넣은 파일을 둘 곳', schema: z.enum(['obsidian', 'root', 'folder', 'beside', 'under']), initial: 'obsidian' as keyof typeof ATTACHMENT_FOLDERS });
