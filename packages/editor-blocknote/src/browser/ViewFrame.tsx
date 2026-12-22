import { useEditorState } from '@blocknote/react';
import type { HTMLAttributes } from 'react';
import type { DocumentEditor } from '../common/DocumentEditor';
import { viewContributionsOf } from './viewContribution';
import './viewFrame.css';

interface ViewFrameProps extends HTMLAttributes<HTMLElement> {
  editor: DocumentEditor;
  /** 화면의 이름 (properties, outline) */
  view: string;
  as?: 'div' | 'nav';
}

/** 본문 밖의 화면(속성, 옆 목차)의 바깥 요소. 기능이 더하는 테두리와 표시를 이 요소가 직접 그린다 */
export function ViewFrame({ editor, view, as: Tag = 'div', children, ...attributes }: ViewFrameProps) {
  // 꾸미는 내용은 문서 말고도 달라지므로 바뀔 때마다 다시 묻는다. 안의 화면(children)은 다시 그리지 않는다
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });
  const decorations = viewContributionsOf(editor).flatMap(({ decorateView }) => decorateView?.(editor, view) ?? []);
  return (
    <Tag {...attributes} {...Object.assign({}, ...decorations.map((decoration) => decoration.attributes))} data-view={view}>
      {decorations.map(({ widget }, index) => (
        <div key={index} className="dd-view-widget">
          {widget}
        </div>
      ))}
      {children}
    </Tag>
  );
}
