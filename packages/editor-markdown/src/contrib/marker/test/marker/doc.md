Marker는 문서의 무엇인가를 가리키고, 번호와 설명을 답니다. 사람, 팀원, 에이전트가 같은 방식으로 달고 고치고 뗍니다.

## 화면에서

- 달기: 글자를 고르면 뜨는 메뉴, 블록의 `⋮⋮` 메뉴, `/` 메뉴에서 "Marker 달기"
- 고치기: 번호나 오른쪽 설명을 누르면 카드가 뜹니다. 종류, 제목, 설명을 적는 대로 바뀝니다.
- 떼기: 카드의 "Marker 떼기". 대상은 그대로입니다.
- 함께 고치는 문서에서는 카드에 단 사람의 이름이 보이고, `Ctrl+Z`로 되돌립니다.

## 명령

- `addMarker({ at, kind, title, text })`: 답니다. 번호는 차례로 붙고 바뀌지 않습니다. 대상이 없거나 둘 이상이면 하지 않습니다.
- `updateMarker(id, { kind, title, text })`: 고칩니다.
- `removeMarker(id)`: 뗍니다.
- `getMarkers(editor)`: 달려 있는 것을 문서의 순서대로 돌려줍니다. `ranges`가 대상의 지금 자리입니다.

에이전트는 가리키는 내용을 `readMarkdown(editor, ranges[0])`로 읽고 `replaceMarkdown({ at: ranges[0], markdown })`으로 바꿉니다. Marker는 바꾼 내용에 그대로 붙어 있습니다.

## 대상

Marker 하나는 대상 하나에 붙습니다.

| 대상 | `at` | 그리는 곳 |
|---|---|---|
| 글자의 일부 | `{ quote: '둘째 날' }` | 그 글자의 색 |
| 블록 | `{ node: 'table' }` | 그 블록의 테두리 |
| 문장 안의 이미지, 멘션 | `{ node: 'mention' }` | 그것의 테두리 |
| 본문 밖의 화면 | `{ view: 'outline' }`, `{ view: 'properties' }` | 그 화면의 테두리 |

- 이어진 블록 여럿을 고르면 같은 번호가 블록마다 붙습니다.
- `heading`이나 `quote`를 함께 적어 하나로 좁힙니다. `findRanges(editor, at)`로 얻은 위치도 됩니다.

## 규칙

- 대상이 자기 표시를 직접 그립니다 (Tiptap의 Decorations). 번호, 설명, 카드는 대상에 묶여 있어서 스크롤하거나 글이 늘어도 어긋나지 않습니다.
- 앞뒤에 쓴 글은 대상에 들어가지 않습니다. 대상을 고치거나 옮기거나 블록의 종류를 바꾸면 따라갑니다.
- 대상을 지우면 Marker도 사라지고, 되돌리면 함께 돌아옵니다. 혼자 쓰는 편집기(`collaboration` 없음)에서는 돌아오지 않습니다.

## 설명의 자리

앱이 편집기 오른쪽에 `<MarkerNotes editor={editor} />`를 놓습니다. 둘을 함께 감싸는 요소에는 `position: relative`를 주고, 그 사이의 요소에는 주지 않습니다.

- `placement="side"`(기본): 그 칸에 모읍니다. 대상과 높이가 같고, 겹치면 아래로 갑니다.
- `placement="beside"`: 블록에 이름표를 붙입니다. 마우스를 올리면 설명이 나옵니다. 글자에는 번호만 보입니다.

## 종류를 더할 때

1. `common/markerTypes.ts`의 `MARKER_KINDS`에 이름을 적습니다.
2. `locales`에 `marker.<종류>`를 적습니다. 빠뜨리면 타입 검사에서 걸립니다.
3. `tokens.css`에 색 `--dd-marker-<종류>`, `markerDecorations.css`에 `[data-marker='<종류>']` 규칙을 적습니다.
4. `test/<종류>/`에 페이지를 만듭니다. 빠뜨리면 테스트가 실패합니다.

## 저장

- 파일에는 남지 않습니다.
- 함께 고치는 문서(`Y.Doc`)에 본문과 따로 있습니다. 앱이 그 문서를 보관하면 함께 남습니다.
