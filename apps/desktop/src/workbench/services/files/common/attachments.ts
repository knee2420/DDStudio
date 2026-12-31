import { z } from 'zod';
import { defineSetting } from '../../../../platform/settings/common/settings';

/** 붙여 넣은 파일을 둘 곳. 기본은 문서와 같은 폴더(`./`) */
export const ATTACHMENT_FOLDERS = { beside: './', under: './attachments', folder: 'attachments', root: '/' } as const;
export type AttachmentLocation = keyof typeof ATTACHMENT_FOLDERS;

export const AttachmentSetting = defineSetting({
  key: 'files.attachments',
  title: '새 첨부 파일을 생성할 위치',
  schema: z.enum(['beside', 'under', 'folder', 'root']),
  initial: 'beside' as AttachmentLocation,
});

export const AttachmentFolderSetting = defineSetting({
  key: 'files.attachmentFolder',
  title: '하위 폴더 이름',
  schema: z.string(),
  initial: 'attachments',
});

/** 상위 폴더 탈출(`..`)과 금지 문자를 제거하고 빈 값이면 `'attachments'`를 돌려준다 */
export function normalizeAttachmentFolderName(raw: string): string {
  const clean = raw
    .replaceAll('\\', '/')
    .split('/')
    .map((segment) => segment.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim())
    .filter((segment) => segment !== '' && segment !== '.' && segment !== '..')
    .join('/');
  return clean || 'attachments';
}

export function resolveAttachmentFolder(location: AttachmentLocation, folderName: string): string {
  if (location === 'beside') return './';
  if (location === 'root') return '/';
  const folder = normalizeAttachmentFolderName(folderName);
  return location === 'under' ? `./${folder}` : folder;
}
