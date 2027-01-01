import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { getHeadings } from '../common/TableOfContents';
import './headingList.css';

/** 제목 목록. 누르면 그 제목으로 간다. 목차 블록과 옆 목차가 함께 쓴다 */
export function HeadingList({ editor }: { editor: Editor }) {
  const headings = useEditorState({ editor, selector: ({ editor }) => getHeadings(editor) });
  const top = Math.min(...headings.map((heading) => heading.level));

  const go = (pos: number) => {
    editor.commands.setTextSelection(pos + 1);
    (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  if (headings.length === 0) return <p className="dd-toc-empty">{message(servicesOf(editor), 'toc.empty')}</p>;
  return (
    <ul className="dd-toc-list">
      {headings.map(({ id, level, text, pos }) => (
        <li key={id} style={{ paddingInlineStart: `${(level - top) * 16}px` }}>
          <Pressable onClick={() => go(pos)}>
            {text}
          </Pressable>
        </li>
      ))}
    </ul>
  );
}
