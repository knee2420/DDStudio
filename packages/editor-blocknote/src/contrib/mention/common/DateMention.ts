import { createExtension, createInlineContentSpec } from '@blocknote/core';
import { Node } from '@tiptap/core';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';

const DATE = String.raw`(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?`;

/** `@2026-12-22 `를 치면 날짜가 된다 */
const dateMentionInput = createExtension({
  key: 'dateMentionInput',
  inputRules: [{ find: new RegExp(`(?<=^|\\s)@${DATE}\\s$`), replace: ({ match }) => [{ type: 'dateMention', props: { date: match[1], time: match[2] ?? '' } }, ' '] }],
});

/** 날짜. 시각이 있으면 리마인더다. 알림은 앱이 울린다 */
export const dateMention = createInlineContentSpec(
  { type: 'dateMention', propSchema: { date: { default: '' }, time: { default: '' } }, content: 'none' } as const,
  {
    render: ({ props: { date, time } }) => {
      const dom = document.createElement('time');
      dom.className = 'dd-date';
      dom.dataset.date = date;
      if (time) dom.dataset.time = time;
      dom.textContent = [date, time].filter(Boolean).join(' ');
      return { dom };
    },
  },
  [dateMentionInput],
);

/** `[date date="2026-12-22" time="09:00"]` */
export const StoredDateMention = Node.create({ name: 'dateMention', ...inlineAtom('dateMention', 'date', ['date', 'time']) });

/** `2026-12-22` 모양. 사용자의 시간대를 따른다 */
export const formatDate = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
