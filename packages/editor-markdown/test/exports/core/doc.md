## 들어 있는 것

- **StarterKit** (`@tiptap/starter-kit`): 확장 묶음. 이 가운데 저장 표기를 고쳐야 하는 문단, 제목, 줄 바꿈, 밑줄, 링크, 목록 항목은 우리 것으로 바꿔 끼웁니다. 기능은 왼쪽 목록의 페이지에서 하나씩 다룹니다. 페이지가 따로 없는 것은 다음과 같습니다.
  - `Document`, `Text`: 모든 문서의 바탕
  - `Dropcursor`: 끌어다 놓을 때 놓일 자리에 선을 보여 줍니다.
  - `Gapcursor`: 구분선이나 코드 블록 앞뒤처럼 글자를 넣을 수 없는 곳에도 커서를 둘 수 있게 합니다.
  - `TrailingNode`: 문서 끝에 늘 빈 문단을 하나 둡니다. 저장할 때는 빠집니다.
- 원문 지키기: HTML, 수식, 링크 정의, frontmatter처럼 편집기가 다루지 않는 글도 버리지 않고 그대로 저장합니다.

## 쓰는 법

- 화면 없이 편집기 만들기: `createEditor({ markdown, extensions, collaboration })`
- 변환만 하기: `parseMarkdown(markdown)`, `serializeMarkdown(doc)`
- 편집 화면: `editor-markdown/react`의 `EditorView`
- 바깥 확장은 `extensions`로 꽂습니다. contrib 전체는 화면 없이 쓸 때 `contribExtensions(services)`, 화면에서 `contribViewExtensions(services)`입니다.
- `parseMarkdown`과 `serializeMarkdown`에는 한 번 만든 확장 목록을 계속 넘깁니다. 목록이 같으면 변환기를 다시 만들지 않습니다.
- 모양: `editor-markdown/react`에 함께 옵니다. 앱은 `:root`에 `--dd-` 토큰을 적어 바꿉니다.
- 속성만 읽고 쓰기: `readFrontmatter(markdown)`, `writeFrontmatter(markdown, 바꿀 속성)`. 읽을 수 없는 속성을 고치려 하면 `EditorError`(`code: 'invalidFrontmatter'`)를 냅니다.

## 자리를 가리켜 읽고 바꾸기

자리는 `{ heading, quote }`로 적습니다. `heading`은 그 제목부터 같은 단계의 다음 제목 앞까지, `quote`는 한 블록 안의 글자입니다. 둘 다 적으면 그 제목 아래에서 찾습니다.

- `findRanges(editor, 자리)`: 맞는 곳을 모두 찾습니다. 비어 있으면 없는 것이고, 둘 이상이면 더 좁혀야 합니다.
- `readMarkdown(editor, 자리)`: 그 자리를 Markdown으로 읽습니다. 자리를 적지 않으면 문서 전체입니다.
- `editor.commands.replaceMarkdown({ at: 자리, markdown })`: 달라진 부분만 바꿉니다. 맞는 곳이 하나가 아니면 `false`입니다. 제안 모드면 제안으로 남습니다.
- `editor.commands.updateMarkdown(markdown)`: 바깥에서 바뀐 문서를 받습니다. 커서와 되돌리기가 남고 `onChange`는 부르지 않습니다.

## 앱이 넣어 주는 기능

편집기는 파일, 문서 목록, 사용자를 모릅니다. 앱이 `services`(`EditorServices`)로 넣어 줍니다. 모두 선택입니다.

- `language`: `ko`(기본), `en`
- 문서: `currentDocument`, `searchDocuments`, `openDocument`, `readDocument`, `watchDocument`, `writeDocument`
- 태그와 멘션: `searchTags`, `openTag`, `searchMentions`
- 파일: `saveFile`, `resolveFile`
- 북마크: `readBookmark`

## EditorView 속성

- `markdown`: 처음 내용. 처음 한 번만 읽습니다. 그 뒤에 파일이 바뀌면 `updateMarkdown`으로 넘깁니다.
- `onChange`: 저장할 내용이 바뀔 때마다 Markdown을 넘겨줍니다. 문서를 띄우기만 해서는 부르지 않습니다.
- `onReady`: 편집기가 준비되면 넘겨줍니다. 아래 화면에 넣습니다.
- `extensions`: 바깥에서 꽂는 확장. 처음 한 번만 읽습니다.
- `collaboration`: 함께 고치는 문서. 검토 > 함께 편집에 설명이 있습니다.
- `editable`: `false`면 읽기 전용. 기본은 `true`. 띄운 뒤에 바꿔도 적용됩니다.

## 편집기 둘레에 놓는 화면

앱이 자리를 정하고 `editor`를 넘깁니다.

- `PropertiesView`: 속성
- `DocumentOutline`: 옆 목차
- `FindReplacePanel`: 찾기와 바꾸기
- `WordCount`: 단어 수와 글자 수

## 테스트

- export 하나에 테스트 파일 하나: `test/exports/<이름>.test.ts`, 화면은 `test/exports/<이름>.browser.test.tsx`. 둘레에 놓는 화면은 그 불릿 폴더의 테스트가 맡습니다.
- 기능 하나에 폴더 하나: `test/features/<불릿>/`, contrib는 `src/contrib/<기능>/test/<불릿>/`. `demo.ts`, `doc.md`, `roundtrip.md`, 테스트를 넣으면 목록에 나옵니다.
- 왕복: 폴더마다 있는 `roundtrip.md`를 읽고 다시 써서 원본과 비교합니다.
