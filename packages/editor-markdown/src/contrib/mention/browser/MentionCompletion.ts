import type { SuggestionOptions } from '@tiptap/suggestion';
import type { JSONContent } from '@tiptap/core';
import { completionOptions, type CompletionItem } from '../../../browser/completion';
import { message } from '../../../browser/messages';
import { servicesOf, type EditorServices } from '../../../common/services';
import { formatDate } from '../common/DateMention';
import { Mention } from '../common/Mention';

const DAYS = [
  ['date.today', 0],
  ['date.tomorrow', 1],
  ['date.yesterday', -1],
] as const;

/** `@`를 치면 사람과 에이전트, 날짜, 문서 목록이 뜬다. `@내일 09:00`처럼 시각까지 치면 리마인더가 된다 */
const suggestion = completionOptions({
  name: 'mentionCompletion',
  char: '@',
  allowSpaces: true,
  items: async (query, editor) => {
    const services = servicesOf(editor);
    if (query.startsWith(' ')) return [];
    const mentions = (await services.searchMentions?.(query)) ?? [];
    const documents = 'wikilink' in editor.schema.nodes ? ((await services.searchDocuments?.(query)) ?? []) : [];
    return [
      ...mentions.map(({ id, label, detail }) => ({ ...entry(label, { type: 'mention', attrs: { id, label } }), key: `mention:${id}`, detail })),
      ...dates(query, services),
      ...documents.map(({ target }) => ({
        ...entry(target, { type: 'wikilink', attrs: { target } }),
        group: message(services, 'mention.document'),
      })),
    ];
  },
});

export const MentionWithCompletion = Mention.configure({ suggestion: suggestion as Omit<SuggestionOptions, 'editor'> });

function dates(query: string, services: EditorServices): CompletionItem[] {
  const [, name, hour, minute] = /^(.*?)(?:\s+(\d{1,2}):(\d{2}))?$/.exec(query.trim())!;
  const time = hour && Number(hour) < 24 && Number(minute) < 60 ? `${hour.padStart(2, '0')}:${minute}` : null;
  const detail = (date: string) => (time ? `${date} ${time} · ${message(services, 'date.reminder')}` : date);
  const group = message(services, 'date.date');

  if (/^\d{4}-\d{2}-\d{2}$/.test(name) && !Number.isNaN(Date.parse(name))) {
    return [{ ...entry(detail(name), { type: 'dateMention', attrs: { date: name, time } }), group }];
  }
  return DAYS.flatMap(([key, offset]) => {
    const label = message(services, key);
    if (!label.toLowerCase().startsWith(name.toLowerCase())) return [];
    const day = new Date();
    day.setDate(day.getDate() + offset);
    const date = formatDate(day);
    return [{ ...entry(label, { type: 'dateMention', attrs: { date, time } }), detail: detail(date), group }];
  });
}

const entry = (label: string, content: JSONContent): CompletionItem => ({
  key: `${content.type}:${label}`,
  label,
  select: (editor, range) => editor.chain().focus().insertContentAt(range, content).run(),
});
