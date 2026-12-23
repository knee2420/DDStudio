import type { FormatHandler } from '../../contract/format';
import { sameContent } from '../../lib/content';

export interface BinaryBody {
  type: 'binary';
}

/** 그림처럼 글이 아닌 파일. 나누지 않고 통째로 정한다 */
export const binaryFormat: FormatHandler<BinaryBody> = {
  id: 'binary',
  accepts: (_, contents) => contents.some((content) => typeof content !== 'string'),
  compare: ({ path, before, after }) => ({
    body: { type: 'binary' },
    changes: sameContent(before, after) ? [] : [{ id: 'content', kind: 'modified', target: 'file', label: path, requires: [] }],
    compose: (rejected) => (rejected.has('content') ? before : after),
  }),
  oneSided: (body) => body,
};
