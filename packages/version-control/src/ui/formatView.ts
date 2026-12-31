import type { ReactNode } from 'react';
import type { ReviewBody } from '../contract/types';

/**
 * 형식 하나를 그리는 화면. ReviewView의 views로 넣는다. 엔진의 FormatHandler와 id로 짝을 짓는다.
 * 앱이 그 파일을 여는 편집기를 그대로 끼운다. 바뀐 곳마다 요소에 data-change를 붙이면 이전·다음과 눈금이 그 자리를 찾는다
 */
export interface FormatView<Body extends ReviewBody = ReviewBody> {
  id: Body['type'];
  Body(props: { body: Body }): ReactNode;
  /** 앞뒤를 통째로 보이는 그림. 안의 변경을 하나씩 짚지 않는다 */
  isPicture?: boolean;
  /** 그림처럼 원문을 볼 수 없는 형식 */
  noSource?: boolean;
}
