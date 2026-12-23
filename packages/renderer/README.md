# renderer

파일을 읽기 전용으로 보여 주고, 원본을 바꾸지 않은 채 근거 자리를 표시합니다.

- `.`: 형식 고르기(`pickProvider`)와 자리 계산. 화면 없이 쓴다
- `./react`: `RendererView`와 provider `pdfProvider`(EmbedPDF) · `imageProvider`

표시(`markers`)와 고른 글(`onPickText`)의 자리는 쪽 크기를 1로 본 값이라 확대해도 맞습니다.
새 형식은 `src/providers/<이름>`에 만들고 `providers`로 넘깁니다. 비밀번호가 걸린 PDF는 아직 열지 못하고 "열지 못했습니다"로 알립니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter renderer dev:page` | 스토리북 열기 |
| `pnpm --filter renderer test` | Node와 Chromium 테스트 |
| `pnpm --filter renderer typecheck` / `lint` | 타입 / 층 규칙 검사 |
