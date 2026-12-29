import './selectionBar.css';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { SelectionBar } from './selectionBar';

registerDocumentLayer({ id: 'selectionBar', place: 'over', order: 8, component: SelectionBar });
