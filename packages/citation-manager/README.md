# citation-manager

서지 정보를 읽고, 찾고, 인용 글과 참고문헌으로 적습니다. 화면도 저장도 하지 않고, 인터넷은 앱이 넣어 줍니다. 원문을 어디에 두었는지 같은 칸은 앱이 `extra`로 더합니다.

```ts
const cite = createCitations({ createId, now: Date.now, extra: () => ({}) });
const search = createScholarSearch({ providers: [openAlex], fetchJson, createId, now: Date.now, extra: () => ({}) });

const { citations } = await search.search({ query: 'museum visitors', signal });
formatInText(citations[0], 'apa'); // (Bae, 2015)
listReferences(citations, 'ieee'); // 참고문헌에 놓을 줄들
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 직접 적은 것, BibTeX, RIS 읽기 | `create`, `parseBibtex`, `parseRis` |
| 학술 검색 | `createScholarSearch`, `openAlex`, `crossref` |
| 같은 자료 합치기 | `isSameWork`, `mergeCitations` |
| 본문의 인용 글과 참고문헌 한 줄 | `formatInText`, `formatReference` |
| 양식의 차례로 세운 참고문헌 | `listReferences` |

## 규칙

- 문서에 인용을 어떻게 적고 참고문헌을 어디에 두는지는 앱이 정한다. 본보기는 `dev/documentCitations.ts`에 있다.
- 모르는 값은 비운다. 해를 모르면 `n.d.`(한글이면 「연도 미상」)로 적는다.
- 양식은 `citationStyles`에, 검색하는 곳은 `ScholarProvider`로 하나씩 는다.
- 인용 양식은 직접 썼다. 흔한 다섯 종류(논문, 책, 보고서, 웹, 문서)의 뼈대만 맞추고, 편저자나 번역자 같은 드문 항목은 다루지 않는다.
- 검색할 때 바깥으로 나가는 것은 찾는 말뿐이다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter citation-manager dev:page` | 스토리북 열기 (5196) |
| `pnpm --filter citation-manager test` | Node와 Chromium 테스트 |
