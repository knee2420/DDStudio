import { afterSpace, SuggestionList, type SuggestionItem } from '../../../browser/SuggestionList';
import { message } from '../../../browser/messages';
import type { EditorUiProps } from '../../../browser/viewContribution';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import type { EditorServices } from '../../../common/services';
import { formatDate } from '../common/DateMention';

const DAYS = [
  ['date.today', 0],
  ['date.tomorrow', 1],
  ['date.yesterday', -1],
] as const;

/** `@`를 치면 사람과 에이전트, 날짜, 문서 목록이 뜬다. `@내일 09:00`처럼 시각까지 치면 리마인더가 된다 */
export const MentionList = ({ editor }: EditorUiProps) => <SuggestionList editor={editor} trigger="@" shouldOpen={afterSpace} items={items} />;

async function items(query: string, { services, schema }: DocumentEditor): Promise<SuggestionItem[]> {
  const mentions = (await services.searchMentions?.(query)) ?? [];
  const documents = 'wikilink' in schema.inlineContentSpecs ? ((await services.searchDocuments?.(query)) ?? []) : [];
  return [
    ...mentions.map(({ id, label, detail }) => ({ ...entry(label, 'mention', { id, label }), key: `mention:${id}`, detail })),
    ...dates(query, services),
    ...documents.map(({ target }) => ({ ...entry(target, 'wikilink', { target }), group: message(services, 'mention.document') })),
  ];
}

function dates(query: string, services: EditorServices): SuggestionItem[] {
  // 시각을 치는 중이면(`내일 09:`) 아직 없는 것으로 본다
  const [, name, hour, minute] = /^(.*?)(?:\s+(?:(\d{1,2}):(\d{2})|[\d:]+))?$/.exec(query.trim())!;
  const time = hour && Number(hour) < 24 && Number(minute) < 60 ? `${hour.padStart(2, '0')}:${minute}` : '';
  const detail = (date: string) => (time ? `${date} ${time} · ${message(services, 'date.reminder')}` : date);
  const group = message(services, 'date.date');

  if (/^\d{4}-\d{2}-\d{2}$/.test(name) && !Number.isNaN(Date.parse(name))) return [{ ...entry(detail(name), 'dateMention', { date: name, time }), group }];
  return DAYS.flatMap(([key, offset]) => {
    const label = message(services, key);
    if (!label.toLowerCase().startsWith(name.toLowerCase())) return [];
    const day = new Date();
    day.setDate(day.getDate() + offset);
    const date = formatDate(day);
    return [{ ...entry(label, 'dateMention', { date, time }), detail: detail(date), group }];
  });
}

const entry = (label: string, type: string, props: Record<string, string>): SuggestionItem => ({
  key: `${type}:${label}`,
  label,
  select: (editor) => editor.insertInlineContent([{ type, props }]),
});
