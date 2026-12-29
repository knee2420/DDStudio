import { getNodeById } from '@blocknote/core';
import { SideMenuExtension } from '@blocknote/core/extensions';
import { useEditorState } from '@blocknote/react';
import { useRef, useState, type MouseEvent } from 'react';
import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { columnConfig, columnRules, columnsConfig } from '../common/Columns';
import './columnsView.css';

const MIN_COLUMN_RATIO = 0.12;
const MIN_COLUMN_PX = 48;

const ColumnsView = ({ slotRef }: BlockViewProps<typeof columnsConfig>) => (
  <div className="dd-columns">
    <div ref={slotRef} className="dd-columns-row" />
  </div>
);

const ColumnView = ({ block, editor, slotRef }: BlockViewProps<typeof columnConfig>) => {
  const columnRef = useRef<HTMLDivElement>(null);
  const [resizing, setResizing] = useState(false);
  const { isEditable, isFirst } = useEditorState({
    editor,
    selector: () => {
      const found = getNodeById(block.id, editor.state.doc);
      const colIndex = found ? editor.state.doc.resolve(found.posBeforeNode).index() : 0;
      return { isEditable: editor.isEditable, isFirst: colIndex === 0 };
    },
  });

  const startResize = (event: MouseEvent<HTMLDivElement>) => {
    const colEl = columnRef.current;
    const rowContent = colEl?.closest('[data-node-view-content-react]');
    if (!isEditable || event.button !== 0 || !colEl || !rowContent) return;

    const found = getNodeById(block.id, editor.state.doc);
    if (!found) return;
    const resolved = editor.state.doc.resolve(found.posBeforeNode);
    const colIndex = resolved.index();
    if (colIndex <= 0) return;

    const colEls = [...rowContent.children]
      .map((child) => child.querySelector<HTMLElement>('.dd-column'))
      .filter((el): el is HTMLElement => el !== null);
    const startWidths = colEls.map((el) => el.getBoundingClientRect().width);
    const totalWidth = startWidths.reduce((sum, width) => sum + width, 0);
    if (totalWidth <= 0 || startWidths.length < 2) return;

    event.preventDefault();
    event.stopPropagation();

    const columnsPos = resolved.before();
    const pairTotal = startWidths[colIndex - 1]! + startWidths[colIndex]!;
    const minPx = Math.min(pairTotal / 2, Math.max(MIN_COLUMN_PX, totalWidth * MIN_COLUMN_RATIO));
    const startX = event.clientX;
    const sideMenu = editor.getExtension(SideMenuExtension);
    const freezeChanged = Boolean(sideMenu && !sideMenu.menuFrozen);
    if (freezeChanged) {
      sideMenu?.freezeMenu();
      const state = sideMenu?.store.state;
      if (state?.show) sideMenu?.store.setState({ ...state, show: false });
    }

    setResizing(true);
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';

    let lastWidths = '';
    const onMove = (moveEvent: globalThis.MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      const leftPx = Math.min(Math.max(startWidths[colIndex - 1]! + dx, minPx), pairTotal - minPx);
      const rightPx = pairTotal - leftPx;
      const next = startWidths.map((width, index) => {
        const px = index === colIndex - 1 ? leftPx : index === colIndex ? rightPx : width;
        return Math.round((px / totalWidth) * 1000) / 10;
      });
      const key = next.join(',');
      if (key === lastWidths) return;
      lastWidths = key;
      editor.commands.setColumnWidths({ pos: columnsPos, widths: next });
    };

    const finish = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', finish, true);
      window.removeEventListener('blur', finish);
      document.body.style.cursor = prevCursor;
      setResizing(false);
      if (freezeChanged) sideMenu?.unfreezeMenu({ restoreFocus: false });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', finish, true);
    window.addEventListener('blur', finish);
  };

  return (
    <div ref={columnRef} className="dd-column" style={{ flexGrow: Number(block.props.width) || 1 }}>
      {isEditable && !isFirst && (
        <div
          className="dd-column-resizer"
          role="separator"
          aria-orientation="vertical"
          contentEditable={false}
          data-resizing={resizing || undefined}
          onMouseDown={startResize}
        />
      )}
      <div ref={slotRef} />
    </div>
  );
};

export const columnsWithView = blockWithView(columnsConfig, {}, ColumnsView);
export const columnWithView = blockWithView(columnConfig, columnRules, ColumnView);
