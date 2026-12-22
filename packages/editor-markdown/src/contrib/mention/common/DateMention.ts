import { Node, nodeInputRule } from '@tiptap/core';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';

const DATE = String.raw`(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?`;

/** 날짜. `[date date="2026-12-22"]`. 시각(`time="09:00"`)이 있으면 리마인더다. 알림은 앱이 울린다 */
export const DateMention = Node.create({
  name: 'dateMention',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    date: { default: '', parseHTML: (element) => element.dataset.date ?? '', renderHTML: ({ date }) => ({ 'data-date': date }) },
    time: { default: null, parseHTML: (element) => element.dataset.time ?? null, renderHTML: ({ time }) => (time ? { 'data-time': time } : {}) },
  }),
  parseHTML: () => [{ tag: 'time[data-date]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['time', { ...HTMLAttributes, class: 'dd-date' }, dateText(node.attrs)],
  renderText: ({ node }) => dateText(node.attrs),
  addInputRules() {
    return [nodeInputRule({ find: new RegExp(`(?:^|\\s)(@${DATE})\\s$`), type: this.type, getAttributes: ([, , date, time]) => ({ date, time: time ?? null }) })];
  },
  ...inlineAtom('dateMention', 'date', ['date', 'time']),
});

const dateText = ({ date, time }: Record<string, string | null>) => [date, time].filter(Boolean).join(' ');

/** `2026-12-22` 모양. 사용자의 시간대를 따른다 */
export const formatDate = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
