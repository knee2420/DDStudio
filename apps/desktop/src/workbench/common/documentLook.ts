import { z } from 'zod';
import { defineCommand } from '../../platform/commands/common/commands';
import { defineSetting } from '../../platform/settings/common/settings';

/** 파일의 글자 그대로 보고 고친다. 다른 문서로 가도 그대로다 */
export const RawTextSetting = defineSetting({ key: 'document.raw', title: '원문(Markdown) 보기', schema: z.boolean(), initial: false as boolean });
export const ToggleRawText = defineCommand('document.toggleRaw');
export const LineWidthSetting = defineSetting({ key: 'document.readableWidth', title: '읽기 좋은 줄 길이', schema: z.boolean(), initial: true as boolean });
export const OutlineFilesSetting = defineSetting({ key: 'outline.files', title: '아웃라인에 딸린 그림과 PDF', schema: z.enum(['title', 'small', 'large']), initial: 'small' as 'title' | 'small' | 'large' });
