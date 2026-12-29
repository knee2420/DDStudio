import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineSetting } from '../../../../platform/settings/common/settings';

/** 커서 뒤에 이어 쓸 글을 보인다 */
export const SuggestText = defineCommand('writing.suggest');
/** 고른 글을 AI로 고치는 창을 연다 */
export const EditSelection = defineCommand('writing.editSelection');

export const AutoSuggestSetting = defineSetting({ key: 'writing.autoSuggest', title: '멈추면 이어 쓸 글 제안', schema: z.boolean(), initial: false });
