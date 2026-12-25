/** 편집기가 재 달라고 하는 일 */
export type MeasuredWork =
  /** 편집기 만들기. 아래 셋이 이 안에서 일어난다 */
  | 'editor.create'
  /** 켠 기능에 맞춰 Markdown 변환기 만들기. 기능 목록이 같으면 다시 만들지 않는다 */
  | 'markdown.prepare'
  | 'editor.schema'
  | 'markdown.parse'
  /** 문서를 화면에 붙이기 */
  | 'editor.mount'
  /** 고친 뒤 문서 전체를 Markdown으로 바꾸기 */
  | 'markdown.serialize';

/** 하는 일을 감싸 재는 방법. 앱이 넘긴다. 받은 일을 꼭 한 번 하고 그 값을 돌려준다 */
export type Measure = <T>(name: MeasuredWork, work: () => T) => T;

export const withoutMeasure: Measure = (_, work) => work();
