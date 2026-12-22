import type { Editor } from '@tiptap/core';
import type { MessageKey } from './messageKey';

/** / 메뉴와 블록 전환 메뉴에 올릴 항목 */
export interface MenuItem {
  id: string;
  /** / 메뉴의 묶음. action은 지금 블록에 하는 일이고, 블록 메뉴에도 나온다 */
  group: 'text' | 'list' | 'media' | 'layout' | 'inline' | 'action';
  label: MessageKey;
  /** 이름 앞에 보일 짧은 글자 */
  icon: string;
  /** 이름 말고도 찾을 수 있는 말 */
  keywords: string[];
  run: (editor: Editor) => void;
  /** 지금 블록을 이 블록으로 바꿀 수 있으면 true. 블록 전환 메뉴에도 나온다 */
  turnInto?: boolean;
  /** 고른 글자에도 할 수 있으면 true. 글자를 고르면 뜨는 메뉴에도 나온다 */
  onText?: boolean;
}

/** 화면 밖(StarterKit)에서 오는 기본 블록 */
export const basicMenuItems: MenuItem[] = [
  { id: 'paragraph', group: 'text', label: 'block.paragraph', icon: 'T', keywords: ['text', 'paragraph'], turnInto: true, run: (editor) => editor.commands.setParagraph() },
  ...([1, 2, 3, 4] as const).map(
    (level): MenuItem => ({
      id: `heading${level}`,
      group: 'text',
      label: `block.heading${level}`,
      icon: `H${level}`,
      keywords: ['heading', `h${level}`, `제목${level}`],
      turnInto: true,
      run: (editor) => editor.commands.setHeading({ level }),
    }),
  ),
  { id: 'quote', group: 'text', label: 'block.quote', icon: '❝', keywords: ['quote'], turnInto: true, run: (editor) => editor.commands.setBlockquote() },
  { id: 'divider', group: 'text', label: 'block.divider', icon: '—', keywords: ['divider', 'line', 'hr'], run: (editor) => editor.commands.setHorizontalRule() },
  { id: 'bulletList', group: 'list', label: 'block.bulletList', icon: '•', keywords: ['bullet', 'list'], turnInto: true, run: (editor) => editor.commands.toggleBulletList() },
  { id: 'orderedList', group: 'list', label: 'block.orderedList', icon: '1.', keywords: ['number', 'ordered', 'list'], turnInto: true, run: (editor) => editor.commands.toggleOrderedList() },
];
