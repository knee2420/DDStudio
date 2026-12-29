import { z } from 'zod';
import { defineCommand } from '../../platform/commands/common/commands';
import { defineSetting } from '../../platform/settings/common/settings';

/** 고치지 않고 읽기만. 다른 문서로 가도 그대로다 */
export const ReadingSetting = defineSetting({ key: 'document.reading', title: '읽기 보기', schema: z.boolean(), initial: false });
export const ToggleReading = defineCommand('document.toggleReading');
