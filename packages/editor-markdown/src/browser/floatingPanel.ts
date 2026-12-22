import { Extension, type Editor } from '@tiptap/core';
import { BubbleMenuPlugin, type BubbleMenuPluginProps } from '@tiptap/extension-bubble-menu';
import { Plugin } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import type { ComponentType } from 'react';

export interface FloatingPanelProps {
  editor: Editor;
}

interface FloatingPanelOptions extends Pick<NonNullable<BubbleMenuPluginProps['options']>, 'placement' | 'offset'> {
  name: string;
  component: ComponentType<FloatingPanelProps>;
  /** 어디에 띄울지. null이면 숨긴다 */
  anchor: (editor: Editor) => DOMRect | null;
}

/** 이 편집기의 떠 있는 화면에 초점이 있는지. 표의 버튼들처럼 여러 개가 함께 뜨기도 한다 */
const inPanel = ({ view }: Editor) => {
  const panel = document.activeElement?.closest('.dd-floating');
  return Boolean(panel && view.dom.parentElement?.contains(panel));
};

/** 커서나 고른 글자를 따라다니는 작은 화면 (Tiptap의 버블 메뉴). 편집기나 떠 있는 화면에 초점이 있을 때만 보인다 */
export const floatingPanel = ({ name, component, anchor, placement = 'top', offset = 8 }: FloatingPanelOptions) =>
  Extension.create({
    name,
    addProseMirrorPlugins() {
      const { editor } = this;
      const element = document.createElement('div');
      element.className = 'dd-floating';
      let panel: ReactRenderer | null = null;
      // Tiptap은 뜰 때 크기를 한 번만 잰다. React가 그린 뒤에 다시 놓게 한다
      const tell = (what: 'show' | 'updatePosition') => editor.view.dispatch(editor.state.tr.setMeta(name, what));
      const resized = new ResizeObserver(() => tell('updatePosition'));

      let dragging = false;
      const shouldShow = () => !dragging && editor.isEditable && (editor.view.hasFocus() || inPanel(editor)) && anchor(editor) !== null;
      return [
        BubbleMenuPlugin({
          editor,
          element,
          pluginKey: name,
          shouldShow,
          // 기본값은 문서가 잠잠해지기를 기다린다. 에이전트가 계속 쓰는 동안에는 잠잠해지지 않는다
          updateDelay: 0,
          getReferencedVirtualElement: () => {
            const rect = anchor(editor);
            return rect && { getBoundingClientRect: () => rect };
          },
          options: {
            placement,
            offset,
            shift: { padding: 8 },
            // 숨길 때 없애서, 다시 뜰 때는 처음 모습으로 뜬다
            onShow: () => {
              panel = new ReactRenderer(component, { editor, props: { editor } });
              element.append(panel.element);
              resized.observe(element);
            },
            onHide: () => {
              resized.disconnect();
              panel?.destroy();
              element.replaceChildren();
            },
          },
        }),
        // 끌어서 고르는 동안에는 숨기고, 손을 떼면 띄운다
        new Plugin({
          view: ({ dom }) => {
            const onPress = () => {
              dragging = true;
            };
            const onRelease = () => {
              if (!dragging) return;
              dragging = false;
              setTimeout(() => !editor.isDestroyed && shouldShow() && tell('show'));
            };
            dom.addEventListener('pointerdown', onPress);
            window.addEventListener('pointerup', onRelease);
            return {
              destroy: () => {
                dom.removeEventListener('pointerdown', onPress);
                window.removeEventListener('pointerup', onRelease);
              },
            };
          },
        }),
      ];
    },
  });
