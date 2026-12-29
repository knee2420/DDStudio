# document-export

우리 문서(Markdown)를 다른 곳에서 여는 파일로 바꿉니다. 화면도 파일 쓰기도 없습니다. 글을 받아 바이트를 돌려줍니다.

```ts
const input = { title: '보고서', author: null, language: 'ko', chapters: [{ title: '보고서', markdown }], readAsset };
const html = await toHtml(input, { paper: 'A4' });   // 그림까지 한 파일에 담는다. PDF는 앱이 이것을 인쇄해 만든다
const docx = await toDocx(input);
const epub = await toEpub(input);                    // 여러 문서면 문서마다 한 장
const plain = await toPlainMarkdown(input);          // 우리 표기를 뺀 Markdown
```

`readAsset(target)`은 글에 적힌 그림의 이름을 받아 `{ bytes, type, width?, height? }`를 돌려줍니다. 없으면 `null`이고, 그 자리에는 이름만 남습니다.

## 우리 표기를 옮기는 법

| 우리 표기 | 내보낸 것 |
|---|---|
| 문서 링크, 멘션, 태그, 날짜 | 보이는 글자 |
| 그림 `![[그림.png\|240]]` | 그림 |
| 콜아웃, 탭, 열, 동기화 블록 | 제목이 있는 인용, 차례로 이어진 글 |
| 다른 문서 넣기, PDF, 북마크 | 이름이나 링크 한 줄 |
| 형광펜 `==글==` | 칠한 글 |
| 제안 `{++더함++}` `{--뺌--}` | 받아들이기 전의 글 |
| 각주 `[^1]` | 위 첨자 번호와, 글 끝의 목록 |
| 수식 `$…$` | `renderMath`를 주면 MathML. 워드에는 적힌 그대로 |
| Mermaid | 코드 그대로 |
| 문서 속성, 주석 `%%…%%`, 블록 이름 `^이름` | 뺀다 |

## 규칙

- 글에 든 HTML은 표만 살린다. 스크립트와 속성은 버린다. 웹 그림은 받지 않고 주소만 남긴다.
- 링크는 `http`, `https`, `mailto`만 살린다.
- 형식 하나가 `src/core/`의 파일 하나다. 모두 `prepare`가 정리한 글에서 만든다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter document-export dev:page` | 스토리북 열기 (5200) |
| `pnpm --filter document-export test` | Node와 Chromium 테스트 |
