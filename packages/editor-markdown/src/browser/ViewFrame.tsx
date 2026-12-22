import type { Editor, ExtensionConfig } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { HTMLAttributes, ReactNode } from 'react';
import './viewFrame.css';

/** 기능이 본문 밖의 화면에 더하는 것: 요소에 붙일 속성과, 그 안의 맨 위에 놓을 것 */
export interface ViewDecoration {
  attributes: HTMLAttributes<HTMLElement> & { [name: `data-${string}`]: string };
  widget?: ReactNode;
}

declare module '@tiptap/core' {
  // Tiptap의 정의와 타입 인자가 같아야 합쳐진다
  interface ExtensionConfig<Options = any, Storage = any> {
    /** 본문 밖의 화면을 꾸민다. addDecorations는 본문에만 닿는다 */
    addViewDecorations?: (editor: Editor, view: string) => ViewDecoration | null;
  }
}

interface ViewFrameProps extends HTMLAttributes<HTMLElement> {
  editor: Editor;
  /** 화면의 이름 (properties, outline) */
  view: string;
  as?: 'div' | 'nav';
}

/** 본문 밖의 화면(속성, 옆 목차)의 바깥 요소. 기능이 더하는 테두리와 표시를 이 요소가 직접 그린다 */
export function ViewFrame({ editor, view, as: Tag = 'div', children, ...attributes }: ViewFrameProps) {
  // 꾸미는 내용은 문서 말고도 달라지므로 바뀔 때마다 다시 묻는다. 안의 화면(children)은 다시 그리지 않는다
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });
  const decorations = editor.extensionManager.extensions.flatMap((extension) => (extension.config as ExtensionConfig).addViewDecorations?.(editor, view) ?? []);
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
