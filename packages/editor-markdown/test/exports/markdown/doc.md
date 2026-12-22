## 들어 있는 것

- `Markdown` (`@tiptap/markdown`). 확장마다 자기 Markdown 표기를 알려 주고, 변환기가 모아서 읽고 씁니다.
- `src/common/markdown`: 변환기가 버리거나 바꾸는 것(HTML, 이스케이프, frontmatter, 빈 줄)을 지키는 우리 코드

## 쓰는 법

- 편집기에서: `createEditor({ markdown })`, `EditorView`의 `markdown` / `onChange`
- 편집기의 내용 쓰기: `editor.getMarkdown()`. 속성까지 들어 있습니다.
- 편집기에 넣기: `setContent`, `insertContent`, `insertContentAt`에 `{ contentType: 'markdown' }`. 블록으로 들어갑니다. 문장 안의 글자는 `replaceMarkdown`으로 바꿉니다.
- 조각을 변환하기: `editor.markdown.parse(markdown)`, `editor.markdown.serialize(doc)`
- 편집기 없이: `parseMarkdown(markdown)`, `serializeMarkdown(doc)`

## 왕복 규칙

- 파일 끝 줄바꿈은 정확히 하나입니다. 편집기가 문서 끝에 붙이는 빈 문단(TrailingNode)은 저장할 때 빠집니다.
- 정해진 표기로 바꿔 씁니다. 예를 들어 원본이 `_기울임_`이어도 `*기울임*`으로 저장됩니다.
- 줄 끝은 LF로 씁니다. CRLF 파일을 지키는 것은 파일을 읽고 쓰는 앱이 할 일입니다.
- 표기로 읽힐 글자는 `\`를 붙여 저장합니다. 다시 열어도 글자 그대로입니다.
- 왕복 검사: 폴더마다 있는 `roundtrip.md`로 "읽고 다시 쓰면 원본과 같다"를 확인합니다.

## 확인하는 법

- 라이브 데모 아래 `Markdown` 탭의 표시가 `왕복 일치`면 지금 내용을 다시 읽고 써도 같습니다.
- `왕복 깨짐`이면 어떻게 바뀌는지 함께 보여 줍니다.
