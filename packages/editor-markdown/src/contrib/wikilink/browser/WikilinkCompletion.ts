import type { Editor } from '@tiptap/core';
import { completion, type CompletionItem } from '../../../browser/completion';
import { readHeadings } from '../../../common/markdown/section';
import { servicesOf } from '../../../common/services';

/** `[[`를 치면 문서 목록, `[[문서#`까지 치면 그 문서의 제목 목록. `![[`면 문서를 넣는다 */
export const WikilinkCompletion = completion({
  name: 'wikilinkCompletion',
  char: '[[',
  allowedPrefixes: null,
  allowSpaces: true,
  items: async (query, editor) => {
    const services = servicesOf(editor);
    // `|` 뒤는 보일 글자라서 사용자가 직접 쓴다
    if (query.includes('|') || query.includes(']')) return [];
    const [target, heading] = query.split('#');
    if (heading === undefined) {
      const documents = (await services.searchDocuments?.(target)) ?? [];
      return documents.map((item) => entry(item.target, { target: item.target }, item.detail));
    }
    const source = target ? await services.readDocument?.(target) : editor.getMarkdown();
    return readHeadings(source ?? '')
      .filter(({ text }) => text.toLowerCase().includes(heading.toLowerCase()))
      .map(({ level, text }) => entry(text, { target, heading: text }, `H${level}`));
  },
});

const entry = (label: string, attrs: { target: string; heading?: string }, detail?: string): CompletionItem => ({
  key: `${attrs.target}#${attrs.heading ?? ''}`,
  label,
  detail,
  select: (editor, range) => {
    const embed = embedRange(editor, range.from);
    if (embed) editor.chain().focus().insertContentAt({ from: embed.from, to: range.to }, { type: 'documentEmbed', attrs }).run();
    else editor.chain().focus().insertContentAt(range, { type: 'wikilink', attrs }).run();
  },
});

/** 줄 첫머리의 `!` 바로 뒤에 친 `[[`인지 */
function embedRange(editor: Editor, from: number): { from: number } | null {
  const $from = editor.state.doc.resolve(from);
  const alone = $from.parentOffset === 1 && $from.parent.textBetween(0, 1) === '!';
  return alone && 'documentEmbed' in editor.schema.nodes ? { from: from - 1 } : null;
}
