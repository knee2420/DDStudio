import { SuggestionList, type SuggestionItem } from '../../../browser/SuggestionList';
import type { EditorUiProps } from '../../../browser/viewContribution';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { readHeadings } from '../../../common/markdown/section';

/** `[[`를 치면 문서 목록, `[[문서#`까지 치면 그 문서의 제목 목록. `![[`면 문서를 넣는다 */
export const DocumentList = ({ editor }: EditorUiProps) => <SuggestionList editor={editor} trigger="[[" items={items} />;

async function items(query: string, editor: DocumentEditor): Promise<SuggestionItem[]> {
  const { services } = editor;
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
}

const entry = (label: string, props: { target: string; heading?: string }, detail?: string): SuggestionItem => ({
  key: `${props.target}#${props.heading ?? ''}`,
  label,
  detail,
  select: (editor) => {
    const { block } = editor.getTextCursorPosition();
    // 줄에 `!`만 있으면 문서를 넣는다
    const embed = editor.state.selection.$from.parent.textContent === '!' && 'documentEmbed' in editor.schema.blockSpecs;
    if (embed) editor.replaceBlocks([block], [{ type: 'documentEmbed', props }]);
    else editor.insertInlineContent([{ type: 'wikilink', props }]);
  },
});
