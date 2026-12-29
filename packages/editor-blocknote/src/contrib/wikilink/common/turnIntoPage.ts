import { blocksToMarkdown } from '../../../common/blockActions';
import type { DocumentEditor } from '../../../common/DocumentEditor';

/** 새 문서의 이름으로 쓸 길이. 넘으면 앞부분만 쓰고 글은 문서에 남긴다 */
const NAME_LENGTH = 50;
/** 글이 그대로 문서의 이름이 되는 블록 */
const TITLED = ['paragraph', 'heading', 'bulletListItem', 'numberedListItem', 'checkListItem', 'toggleListItem'];

interface TextPart {
  type: string;
  text?: string;
  styles?: object;
}

/** 커서가 든 블록과 딸린 것을 새 문서로 옮기고, 그 자리에 링크를 남긴다. 문서를 만들지 못하면 글은 그대로다 */
export async function turnIntoPage(editor: DocumentEditor): Promise<void> {
  const { block } = editor.getTextCursorPosition();
  const parts = (Array.isArray(block.content) ? block.content : []) as TextPart[];
  const text = parts.map((part) => part.text ?? '').join('').replace(/\s+/g, ' ').trim();
  const isPlain = parts.every(({ type, styles }) => type === 'text' && Object.keys(styles ?? {}).length === 0);
  // 서식이나 링크가 있는 글은 이름으로만 옮기면 잃으므로 문서에도 적는다
  const isWhole = TITLED.includes(block.type) && isPlain && text.length <= NAME_LENGTH;
  const before = blocksToMarkdown(editor, [block.id]);
  const markdown = isWhole ? blocksToMarkdown(editor, block.children.map(({ id }) => id)) : before;

  const target = await editor.services.createDocument!(text.slice(0, NAME_LENGTH).trim(), markdown);
  if (target === null || !editor.getBlock(block.id)) return;
  const link = { type: 'paragraph', content: [{ type: 'wikilink', props: { target } }] };
  // 만드는 사이에 글을 더 고쳤으면 지우지 않고 아래에 링크만 둔다
  if (blocksToMarkdown(editor, [block.id]) === before) editor.replaceBlocks([block.id], [link] as never);
  else editor.insertBlocks([link] as never, block.id, 'after');
}
