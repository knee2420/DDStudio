import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { message } from '../../../browser/messages';
import { ViewFrame } from '../../../browser/ViewFrame';
import { servicesOf } from '../../../common/services';
import { getHeadings } from '../common/TableOfContents';
import { HeadingList } from './HeadingList';
import './documentOutline.css';

/** 옆 목차. 앱이 편집기 옆에 놓는다. 제목이 둘 이상일 때만 보인다 */
export function DocumentOutline({ editor }: { editor: Editor }) {
  const shown = useEditorState({ editor, selector: ({ editor }) => getHeadings(editor).length > 1 });
  if (!shown) return null;
  return (
    <ViewFrame editor={editor} view="outline" as="nav" className="dd-controls dd-doc-outline" aria-label={message(servicesOf(editor), 'block.toc')}>
      <HeadingList editor={editor} />
    </ViewFrame>
  );
}
