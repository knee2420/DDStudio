import { contribExtensions, createEditor, findRanges, type Contribution, type DocumentEditor } from '../src/index';

/** 기능 테스트 도우미: contrib를 모두 켜고 Markdown을 열어 고친 뒤 Markdown으로 돌려준다 */
export function editMarkdown(markdown: string, edit: (editor: DocumentEditor) => void, extensions: readonly Contribution[] = contribExtensions()): string {
  const editor = createEditor({ markdown, extensions });
  edit(editor);
  const result = editor.getMarkdown();
  editor.destroy();
  return result;
}

/** 글자의 바로 앞과 뒤. BlockNote는 블록마다 상자가 있어 위치 숫자를 세기 어렵다 */
export const before = (editor: DocumentEditor, quote: string): number => findRanges(editor, { quote })[0].from;
export const after = (editor: DocumentEditor, quote: string): number => findRanges(editor, { quote })[0].to;

/** 글자 일부에 해당하는 자리 */
export const rangeOf = (editor: DocumentEditor, quote: string) => findRanges(editor, { quote })[0];
export const text = (value: string) => ({ type: 'text', text: value });
