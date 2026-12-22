import { afterSpace, SuggestionList, type SuggestionItem } from '../../../browser/SuggestionList';
import type { EditorUiProps } from '../../../browser/viewContribution';
import type { DocumentEditor } from '../../../common/DocumentEditor';

/** `#`과 글자를 치면 이미 쓴 태그 목록이 뜬다. 하위 태그는 `#상위/하위`로 쓴다 */
export const TagList = ({ editor }: EditorUiProps) => <SuggestionList editor={editor} trigger="#" minQueryLength={1} shouldOpen={afterSpace} items={items} />;

async function items(query: string, { services }: DocumentEditor): Promise<SuggestionItem[]> {
  const tags = (await services.searchTags?.(query)) ?? [];
  return tags.map((name) => ({ key: name, label: `#${name}`, select: (editor) => editor.insertInlineContent([{ type: 'hashtag', props: { name } }, ' ']) }));
}
