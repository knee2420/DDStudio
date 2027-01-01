import { useEditorState } from '@blocknote/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { message } from '../../../browser/messages';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { getHeadings } from '../common/TableOfContents';
import './headingList.css';

/** 제목 목록. 누르면 그 제목으로 간다. 목차 블록과 옆 목차가 함께 쓴다 */
export function HeadingList({ editor, marksCurrent = false }: { editor: DocumentEditor; /** 커서가 있는 절을 짚는다 */ marksCurrent?: boolean }) {
  const headings = useEditorState({ editor, on: 'change', selector: () => getHeadings(editor) });
  const current = useEditorState({ editor, on: 'all', selector: () => (marksCurrent ? getHeadings(editor).findLast(({ pos }) => pos <= editor.state.selection.from)?.id : undefined) });
  const top = Math.min(...headings.map((heading) => heading.level));

  const go = (id: string, pos: number) => {
    editor.setTextCursorPosition(id);
    (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  if (headings.length === 0) return <p className="dd-toc-empty">{message(editor.services, 'toc.empty')}</p>;
  return (
    <ul className="dd-toc-list">
      {headings.map(({ id, level, text, pos }) => (
        <li key={id} style={{ paddingInlineStart: `${(level - top) * 16}px` }}>
          <Pressable aria-current={id === current ? 'location' : undefined} onClick={() => go(id, pos)}>
            {text}
          </Pressable>
        </li>
      ))}
    </ul>
  );
}
