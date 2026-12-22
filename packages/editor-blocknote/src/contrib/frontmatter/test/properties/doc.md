## 들어 있는 것

- `PropertiesView` (`editor-blocknote/react`): 앱이 편집기 위에 놓습니다.
- `readFrontmatter`, `writeFrontmatter` (`editor-blocknote`): 편집기 없이 읽고 씁니다.

## 쓰는 법

- 속성이 없는 문서의 맨 위에서 `---`
- 종류: 글자, 목록, 숫자, 체크박스, 날짜, 날짜와 시간, 태그. 값의 모양을 보고 정합니다.
- 목록과 태그는 쉼표로 나눕니다.

## 단축키

- 속성 추가 `Ctrl+;`

## Markdown 표기

- `---` 사이의 YAML
- 고친 속성만 바꿉니다. 주석과 나머지 속성은 그대로 둡니다.
- 읽을 수 없는 YAML은 고치지 않고 원문 그대로 저장합니다.
