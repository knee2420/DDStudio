import type { Contribution } from '../../../common/contribution';
import { Markers } from './Marker';

/** 문서의 한 부분에 붙이는 표시 */
export const marker: Contribution = {
  name: 'marker',
  extensions: [Markers],
};
