import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEffect, useRef } from 'react';
import { CompletionList, type CompletionListHandle } from '../../../browser/CompletionList';
import type { MenuItem } from '../../../common/menuItem';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import './blockMenu.css';

interface BlockMenuProps {
  editor: Editor;
  items: MenuItem[];
  onClose: () => void;
}

/** ⋮⋮를 누르면 뜨는 메뉴: 블록 전환, 복제, 이동, 삭제 */
export function BlockMenu({ editor, items, onClose }: BlockMenuProps) {
  const services = servicesOf(editor);
  const menu = useRef<HTMLDivElement>(null);
  const list = useRef<CompletionListHandle>(null);
  const shown = [...items.filter((item) => item.group === 'action'), ...items.filter((item) => item.turnInto)];

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      // ⋮⋮를 다시 누르면 그 버튼이 닫는다
      if (!menu.current?.parentElement?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const handled = event.key === 'Escape' ? (onClose(), true) : list.current?.onKeyDown(event);
      if (!handled) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const run = (item: MenuItem) => {
    if (item.turnInto) {
      // 전환 명령은 글자 선택에서 동작한다. 고른 블록들의 글자를 고른다
      const { doc, selection, tr } = editor.state;
      editor.view.dispatch(tr.setSelection(TextSelection.between(doc.resolve(selection.from), doc.resolve(selection.to))));
    }
    item.run(editor);
    editor.commands.focus();
    onClose();
  };

  return (
    <div className="dd-popup dd-block-menu" ref={menu}>
      <CompletionList
        ref={list}
        entries={shown.map((item) => ({
          key: item.id,
          label: message(services, item.label),
          icon: item.icon,
          group: message(services, item.group === 'action' ? 'group.action' : 'handle.turnInto'),
        }))}
        onSelect={(index) => run(shown[index])}
      />
    </div>
  );
}
