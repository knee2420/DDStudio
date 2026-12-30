# renderer

파일을 보여 주고, 사용자와 에이전트가 PDF를 함께 다루게 합니다. PDF 엔진은 EmbedPDF입니다.

- `.`: 형식 고르기, 자리 계산, 근거 태그(`evidenceMarkers`, `parseEvidenceTag`). 화면 없이 쓴다
- `./react`: `RendererView`, `pdfProvider` · `imageProvider` · `webProvider`, 에이전트 도구 `pdfTools`, 글꼴 `addPdfFonts`
- `./node`: `openPdf(bytes)`. 화면 없이 같은 명령을 쓴다

## 쓰는 법

```tsx
<RendererView
  providers={DEFAULT_PROVIDERS}
  source={{ id, name, bytes }}
  editable author="나"             // 빼면 읽기만 한다
  markers={markers} activeMarker={id} target={{ page, region }}
  onCite={(evidence) => …}          // 고른 글을 인용할 때
  onSave={(bytes) => …}             // 파일에 쓰는 일은 앱이 한다
  onSession={setSession}            // 열린 PDF에 명령을 보내는 창구
  approve={(request) => …}          // 에이전트의 위험한 명령을 허락할지
/>
```

`session.run(명령, 입력)`과 `openPdf(bytes)`의 `run`은 이름과 결과가 같습니다.

| 묶음 | 명령 |
|---|---|
| 읽기 | `info` `readText` `readPieces` `outline` `pageImage` `search` |
| 근거 | `locate` `checkEvidence` |
| 표시 | `listMarks` `addMarks` `updateMark` `removeMarks` `replyMark` `reviewMark` `exportMarks` `importMarks` |
| 양식 | `listFields` `fillFields` |
| 쪽 | `rotatePages` `movePages` `deletePages` `insertBlankPage` `insertPdf` `extractPages` |
| 가리기 | `applyRedactions` |
| 기록 | `undo` `redo` `save` |

에이전트에게는 `pdfTools(session, 이름)`을 줍니다. 자기가 단 표시만 고칠 수 있고, `deletePages`와 `applyRedactions`는 `approve`가 허락해야 합니다.

## 웹 페이지

```tsx
<RendererView
  providers={DEFAULT_PROVIDERS}
  source={{ id, name, mime: 'text/html', url, bytes }} // 담아 둔 HTML
  quotes={[{ id, kind: 'evidence', label, quote }]}     // 문장으로 찾아 짚는다
  onQuotesFound={(found) => …}                          // id마다 exact · close · none
  target={{ page: 1, quote }}
  onOpenLink={(url) => …}                               // 링크를 어디서 열지는 앱이 정한다
/>
```

- 페이지는 `allow-scripts`가 없는 iframe 안에 있습니다. 태그를 다시 걷어 내고, CSP로 바깥 요청도 막습니다. 그림은 [그림 불러오기]를 눌러야 불러옵니다.
- 너비와 글자 크기에 따라 줄이 바뀌므로 자리가 아니라 문장으로 짚습니다. 원문에 없는 문장(`close`, `none`)은 표시하지 않습니다.
- 살아 있는 사이트를 여는 보기가 아닙니다. 페이지를 가져오는 일은 `web-crawler`가 합니다.

## 알아 둘 것

- 자리는 쪽 크기를 1로 본 값이라 확대하거나 돌려도 맞습니다. `markers`는 쪽 번호로 놓으므로 쪽을 옮기면 앱이 다시 계산해 주세요.
- `checkEvidence`는 글이 원문에 있는지만 봅니다. 주장을 뒷받침하는지는 에이전트가 판단합니다.
- 메모와 양식에 한글을 쓰려면 PDF를 열기 전에 `addPdfFonts`로 한글 글꼴을 넣어야 합니다. 없으면 네모로 보입니다.
- `./node`는 엔진을 WebAssembly로 씁니다. EmbedPDF의 Windows용 네이티브 엔진은 문서를 열 때 프로세스가 죽었습니다.
- 새 형식은 `src/providers/<이름>`에 만들고 `providers`로 넘깁니다.
- `dev/samples`의 PDF는 `node dev/samples/build.mjs`로 만든 가상 자료입니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter renderer dev:page` | 스토리북 열기 |
| `pnpm --filter renderer test` | Node와 Chromium 테스트 |
| `pnpm --filter renderer typecheck` / `lint` | 타입 / 층 규칙 검사 |
