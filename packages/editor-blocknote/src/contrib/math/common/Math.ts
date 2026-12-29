import { createExtension, type BlockConfig } from '@blocknote/core';
import { SourceBlockWithPreviewExtension } from '@blocknote/core/extensions';
import type { JSONContent } from '@tiptap/core';
import { insertBlock } from '../../../common/blockActions';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import type { BlockShape } from '../../../common/markdown/blockShape';

/** 수식 블록. 글은 LaTeX 원문이다. open과 close는 파일의 `$$` 안쪽에 있던 줄바꿈이고, 저장할 때 원본과 같게 쓰려고 들고 있는다 */
export const mathConfig = { type: 'mathBlock', propSchema: { open: { default: '\n' }, close: { default: '\n' } }, content: 'plain' } as const satisfies BlockConfig;
export const mathRules = { meta: { code: true, defining: true, isolating: false, hasPreview: true } };

/** 빈 줄에서 `$$`와 띄어쓰기를 치면 수식이 된다 */
export const mathInput = createExtension({ key: 'mathInput', inputRules: [{ find: /^\$\$\s$/, replace: () => ({ type: 'mathBlock', props: {}, content: [] }) }] });

const STORED = /^\$\$(\s*)([\s\S]*?)(\s*)\$\$$/;

/** `$$` … `$$`. 수식이 아닌 원문이면 null */
export function readMath({ content = [] }: JSONContent): BlockShape[] | null {
  const match = STORED.exec(content.map(({ text }) => text).join(''));
  if (!match) return null;
  const [, open, source, close] = match;
  return [{ type: 'mathBlock', props: { open, close }, content: source ? [{ type: 'text', text: source }] : [] }];
}

export function writeMath({ props = {}, content = [] }: BlockShape): JSONContent {
  const source = content.map(({ text }) => text ?? '').join('');
  // 한 줄로 적혀 있던 수식도 여러 줄이 되거나 비면 줄을 나눈다. `$$$$`는 수식으로 읽히지 않는다
  const isShort = !props.open && !props.close && source !== '' && !source.includes('\n');
  const [open, close] = isShort ? ['', ''] : [props.open || '\n', props.close || (source ? '\n' : '')];
  return { type: 'rawBlock', content: [{ type: 'text', text: `$$${open}${source}${close}$$` }] };
}

/** 수식을 넣고, 원문을 적는 창을 바로 연다. BlockNote의 수식 항목과 같다 */
export function insertMath(editor: DocumentEditor): void {
  const { id } = insertBlock(editor, { type: 'mathBlock' });
  editor.getExtension(SourceBlockWithPreviewExtension)?.store.setState((state) => ({ ...state, popupOpen: id }));
  requestAnimationFrame(() => {
    if (!editor.getBlock(id)) return;
    editor.setTextCursorPosition(id, 'end');
    editor.focus();
  });
}
