# document-parsers

워드, 엑셀, 파워포인트, 표(csv), 한글(hwpx), 전자책(epub) 파일을 Markdown 글로 읽습니다. 화면은 없습니다.

```ts
const format = formatOf('보고서.docx');            // 모르는 형식이면 null
const { title, author, parts } = parseDocument(format, bytes);
parts[0].markdown;                                 // 제목, 목록, 표가 살아 있는 글
```

| 형식 | 한 조각(part) | 살리는 것 |
|---|---|---|
| `docx` | 문서 전체 | 제목, 목록, 표, 굵게·기울임·취소선, 링크 |
| `xlsx` | 시트 하나 | 칸의 값, 날짜 |
| `pptx` | 슬라이드 하나 | 제목, 글, 표, 발표자 메모 |
| `csv` | 표 하나 | 칸. 쉼표, 탭, 쌍반점을 스스로 알아낸다. UTF-8이 아니면 EUC-KR로 읽는다 |
| `hwpx` | 구역 하나 | 글과 표 |
| `epub` | 장 하나 | 제목, 목록, 표, 링크 |

## 규칙

- 같은 파일은 언제나 같은 글이 된다. 앱은 글자 자리로 근거를 가리키므로, 읽는 법을 바꾸면 `PARSER_VERSION`을 올린다.
- 읽지 못하면 `ParseError`를 던진다. 까닭은 `code`다: `broken`(깨짐), `locked`(암호), `unsupported`(모르는 형식), `too_large`(풀면 너무 큼).
- 지운 것으로 표시된 글(변경 내용 추적)은 읽지 않는다. 그림, 도형, 수식의 결과가 저장되지 않은 칸은 버린다.
- 옛 형식(`doc`, `xls`, `ppt`, `hwp`)은 읽지 않는다.
- 형식 하나가 `src/core/formats/`의 파일 하나다. 더하면 `formats/index.ts`의 표에 한 줄을 더한다. 모두 `test/formats.test.ts`의 같은 시험을 지난다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter document-parsers dev:page` | 스토리북 열기 (5199) |
| `pnpm --filter document-parsers test` | Node와 Chromium 테스트 |
