import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { Markers } from './Marker';

/** 문서의 한 부분에 붙이는 표시 */
export const marker: Contribution = {
  name: 'marker',
  extensions: [tiptapExtension(Markers)],
};
