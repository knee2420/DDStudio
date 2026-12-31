import type { FileReview } from '../../contract/types';
import type { BinaryBody } from '../../formats/binary/index';
import type { FormatView } from '../formatView';
import { isPicture, Pictures } from './Pictures';

const binaryView: FormatView<BinaryBody> = { id: 'binary', Body: () => <Pictures />, isPicture: true, noSource: true };
/** 글로 적힌 그림(SVG). 그림으로도 원문으로도 본다 */
const drawingView: FormatView = { id: 'text', Body: () => <Pictures />, isPicture: true };

/** 앱이 넣은 화면을 먼저 찾는다. 없으면 null이고 원문으로 보인다 */
export function viewFor({ body, before, after, entry }: FileReview, views: readonly FormatView[]): FormatView | null {
  const found = views.find((view) => view.id === body.type);
  if (found) return found;
  if (body.type === 'binary' || [before, after].some((content) => content !== null && typeof content !== 'string')) return binaryView;
  return isPicture(entry.path) ? drawingView : null;
}
