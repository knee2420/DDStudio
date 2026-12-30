export type EditorErrorCode =
  | 'invalidFrontmatter'
  | 'footnoteTargetNotFound'
  | 'footnoteInCodeBlock'
  | 'invalidTable'
  | 'invalidTableChange';

/** 편집기가 내는 오류. 문구가 아니라 코드를 넘기고, 보일 글자는 받는 쪽이 정한다 */
export class EditorError extends Error {
  constructor(readonly code: EditorErrorCode) {
    super(code);
  }
}
