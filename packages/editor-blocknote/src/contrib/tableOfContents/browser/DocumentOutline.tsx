import { useEditorState } from '@blocknote/react';
import { message } from '../../../browser/messages';
import { ViewFrame } from '../../../browser/ViewFrame';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { getHeadings } from '../common/TableOfContents';
import { HeadingList } from './HeadingList';
import './documentOutline.css';

/** 옆 목차. 앱이 편집기 옆에 놓는다. 제목이 둘 이상일 때만 보인다 */
export function DocumentOutline({ editor }: { editor: DocumentEditor }) {
  const shown = useEditorState({ editor, on: 'change', selector: () => getHeadings(editor).length > 1 });
  if (!shown) return null;
  return (
    <ViewFrame editor={editor} view="outline" as="nav" className="dd-controls dd-doc-outline" aria-label={message(editor.services, 'block.toc')}>
      <HeadingList editor={editor} marksCurrent />
    </ViewFrame>
  );
}
