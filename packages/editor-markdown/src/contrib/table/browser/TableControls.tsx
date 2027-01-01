import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { addColumn, addRow, TableMap } from '@tiptap/pm/tables';
import { useEditorState } from '@tiptap/react';
import { floatingPanel, type FloatingPanelProps } from '../../../browser/floatingPanel';
import { message } from '../../../browser/messages';
import type { MessageKey } from '../../../common/messageKey';
import { servicesOf } from '../../../common/services';
import { CELL_COLORS } from '../common/Table';
import './tableControls.css';

type Action = [icon: string, label: MessageKey, run: (chain: ChainedCommands) => ChainedCommands];

const ACTIONS: Action[][] = [
  [
    ['↥+', 'table.rowAbove', (chain) => chain.addRowBefore()],
    ['↧+', 'table.rowBelow', (chain) => chain.addRowAfter()],
    ['↤+', 'table.columnLeft', (chain) => chain.addColumnBefore()],
    ['↦+', 'table.columnRight', (chain) => chain.addColumnAfter()],
  ],
  [
    ['▤', 'table.headerRow', (chain) => chain.toggleHeaderRow()],
    ['▥', 'table.headerColumn', (chain) => chain.toggleHeaderColumn()],
    ['⊟', 'table.merge', (chain) => chain.mergeCells()],
    ['⊞', 'table.split', (chain) => chain.splitCell()],
  ],
  [
    ['행×', 'table.deleteRow', (chain) => chain.deleteRow()],
    ['열×', 'table.deleteColumn', (chain) => chain.deleteColumn()],
    ['표×', 'table.deleteTable', (chain) => chain.deleteTable()],
  ],
];

const ALIGNMENTS = [
  ['⇤', 'table.alignLeft', 'left'],
  ['⇹', 'table.alignCenter', 'center'],
  ['⇥', 'table.alignRight', 'right'],
] as const;

function TableControlsPanel({ editor }: FloatingPanelProps) {
  const services = servicesOf(editor);
  const can = useEditorState({ editor, selector: ({ editor }) => ({ merge: editor.can().mergeCells(), split: editor.can().splitCell() }) });

  return (
    <Toolbar className="dd-controls dd-doc-toolbar" aria-label={message(services, 'block.table')}>
      {ACTIONS.map((group, index) => (
        <div key={index}>
          {group.map(([icon, label, run]) => (
            <Toolbar.Item
              key={label} render={<Pressable
              title={message(services, label)}
              aria-label={message(services, label)}
              disabled={(label === 'table.merge' && !can.merge) || (label === 'table.split' && !can.split)}
              onClick={() => run(editor.chain().focus()).run()} />}>
              {icon}
            </Toolbar.Item>
          ))}
        </div>
      ))}
      <div>
        {ALIGNMENTS.map(([icon, label, align]) => (
          <Toolbar.Item key={label} render={<Pressable title={message(services, label)} aria-label={message(services, label)} onClick={() => editor.chain().focus().alignTableColumn(align).run()} />}>
            {icon}
          </Toolbar.Item>
        ))}
      </div>
      <div role="group" aria-label={message(services, 'table.color')}>
        {[null, ...CELL_COLORS].map((color) => {
          const label = message(services, color ? `color.${color}` : 'table.noColor');
          return (
            <Toolbar.Item key={label} render={<Pressable className="dd-swatch" title={label} aria-label={label} data-color={color ?? undefined} onClick={() => editor.chain().focus().setCellAttribute('color', color).run()} />}>
              {color ? '' : '∅'}
            </Toolbar.Item>
          );
        })}
      </div>
    </Toolbar>
  );
}

/** 커서가 든 표와 그 위치 */
function currentTable(editor: Editor) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === 'table') return { table: $from.node(depth), pos: $from.before(depth) };
  }
  return null;
}

function tableRect(editor: Editor): DOMRect | null {
  const current = currentTable(editor);
  const dom = current && editor.view.nodeDOM(current.pos);
  if (!(dom instanceof HTMLElement)) return null;
  return (dom.querySelector('table') ?? dom).getBoundingClientRect();
}

/** 표 끝의 + 버튼 */
const addButton = (label: MessageKey, add: typeof addRow, end: (map: TableMap) => number) =>
  function AddButton({ editor }: FloatingPanelProps) {
    const text = message(servicesOf(editor), label);
    const run = () => {
      const current = currentTable(editor);
      if (!current) return;
      const map = TableMap.get(current.table);
      const rect = { map, table: current.table, tableStart: current.pos + 1, left: 0, top: 0, right: map.width, bottom: map.height };
      editor.view.dispatch(add(editor.state.tr, rect, end(map)));
    };
    return (
      <div className="dd-controls dd-doc-toolbar">
        <Pressable title={text} aria-label={text} onClick={run}>
          +
        </Pressable>
      </div>
    );
  };

/** 커서가 표 안에 있으면 표 위에 뜬다 */
export const TableControls = floatingPanel({
  name: 'tableControls',
  component: TableControlsPanel,
  placement: 'top-start',
  // 아래로 뒤집히면 + 버튼을 덮지 않게 더 내려간다
  offset: ({ placement }) => (placement.startsWith('bottom') ? 48 : 8),
  anchor: tableRect,
});
export const TableAddRow = floatingPanel({
  name: 'tableAddRow',
  component: addButton('table.addRow', addRow, (map) => map.height),
  placement: 'bottom',
  anchor: tableRect,
});
export const TableAddColumn = floatingPanel({
  name: 'tableAddColumn',
  component: addButton('table.addColumn', addColumn, (map) => map.width),
  placement: 'right',
  anchor: tableRect,
});
