import type { ReactNode } from 'react';
import type { ReviewBody } from '../contract/types';

/** 형식 하나를 그리는 화면. ReviewView의 views로 넣는다. 엔진의 FormatHandler와 id로 짝을 짓는다 */
export interface FormatView<Body extends ReviewBody = ReviewBody> {
  id: Body['type'];
  /** 읽기 좋은 모양. 없으면 원문만 보인다 */
  Body?(props: { body: Body }): ReactNode;
  /** 원문. 없으면 줄 비교로 그린다 */
  Source?(props: { body: Body }): ReactNode;
  /** 그림처럼 원문을 볼 수 없는 형식 */
  noSource?: boolean;
}
