# scaffold-sync

Markdown의 제목과 아웃라인의 불릿을 서로 맞춥니다. 화면은 없습니다. 글을 받아 바뀐 글을 돌려주므로, 앱이 편집기나 파일에 적습니다.

```ts
const headings = readHeadings(markdown);
const { markdown: next } = moveHeading(markdown, headings[2].id, { to: headings[0].id, where: 'before' });
const nodes = markdownToNodes(markdown); // 아웃라인으로 보내기
const text = nodesToMarkdown(nodes, { level: 2 }); // 문서로 보내기
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 목차 읽기, 커서가 든 제목 | `readHeadings`, `headingAt` |
| 본문까지 옮기기, 깊이 바꾸기 | `moveHeading`, `shiftHeading` |
| 이름 고치기, 더하기, 지우기 | `renameHeading`, `addHeading`, `removeHeading` |
| 고친 뒤에도 같은 제목으로 알아보기 | `keepIds(before, after)` |
| 아웃라인과 문서 사이로 보내기 | `markdownToNodes`, `nodesToMarkdown` |
| 함께 쓰는 글 퍼뜨리기 | `spreadMirror` |

## 규칙

- 고치는 줄 말고는 한 글자도 바꾸지 않는다. 옮긴 본문, 표, 코드가 그대로 남는다.
- 코드 울타리와 문서 속성(`---`) 안의 `#`은 제목이 아니다.
- 제목을 옮기면 그 아래 제목까지 함께 가고, 새 자리에 맞게 깊이가 바뀐다. 깊이는 1에서 6이다.
- 제 아래로는 옮길 수 없다. 이때는 글이 그대로다.
- 번호(`id`)는 글을 읽을 때마다 새로 매긴다. 편집하는 동안 이어 쓰려면 `keepIds`를 부른다.
- 함께 쓰는 글이 한 곳에서만 바뀌었으면 나머지로 퍼진다. 두 곳에서 다르게 바뀌었으면 고르지 않고 「충돌」로 알린다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter scaffold-sync dev:page` | 스토리북 열기 (5197) |
| `pnpm --filter scaffold-sync test` | Node와 Chromium 테스트 |
