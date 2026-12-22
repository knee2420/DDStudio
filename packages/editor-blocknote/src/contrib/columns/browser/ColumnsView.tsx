import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { columnConfig, columnRules, columnsConfig } from '../common/Columns';
import './columnsView.css';

const ColumnsView = ({ slotRef }: BlockViewProps<typeof columnsConfig>) => (
  <div className="dd-columns">
    <div ref={slotRef} className="dd-columns-row" />
  </div>
);

const ColumnView = ({ block, slotRef }: BlockViewProps<typeof columnConfig>) => (
  <div className="dd-column" style={{ flexGrow: Number(block.props.width) || 1 }}>
    <div ref={slotRef} />
  </div>
);

export const columnsWithView = blockWithView(columnsConfig, {}, ColumnsView);
export const columnWithView = blockWithView(columnConfig, columnRules, ColumnView);
