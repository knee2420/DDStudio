import { Mention as TiptapMention } from '@tiptap/extension-mention';
import { requireAttribute } from '../../../common/markdown/tiptapNotation';

/** 사람이나 에이전트를 가리킨다. `[@ id="…" label="이름"]` (Tiptap의 멘션) */
export const Mention = TiptapMention.extend({
  markdownTokenizer: requireAttribute(TiptapMention.config.markdownTokenizer!, ['id']),
}).configure({ HTMLAttributes: { class: 'dd-mention' } });
