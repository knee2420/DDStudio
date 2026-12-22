import { completion } from '../../../browser/completion';
import { servicesOf } from '../../../common/services';

/** `#`과 글자를 치면 이미 쓴 태그 목록이 뜬다. 하위 태그는 `#상위/하위`로 쓴다 */
export const HashtagCompletion = completion({
  name: 'hashtagCompletion',
  char: '#',
  minQueryLength: 1,
  items: async (query, editor) => {
    const tags = (await servicesOf(editor).searchTags?.(query)) ?? [];
    return tags.map((tag) => ({
      key: tag,
      label: `#${tag}`,
      select: (editor, range) => editor.chain().focus().insertContentAt(range, [{ type: 'hashtag', attrs: { name: tag } }, { type: 'text', text: ' ' }]).run(),
    }));
  },
});
