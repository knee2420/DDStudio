# citation-manager

서지 정보를 읽고, 찾고, 인용 글과 참고문헌으로 적습니다. 화면도 저장도 하지 않고, 인터넷은 앱이 넣어 줍니다. 모양은 `contracts`의 `Citation`입니다.

```ts
const cite = createCitations({ createId, now: Date.now });
const search = createScholarSearch({ providers: [openAlex], fetchJson, createId, now: Date.now });

const { citations } = await search.search({ query: 'museum visitors', signal });
const link = citationLink(citations[0], 'apa'); // [(Bae, 2015)](#cite-…)
const next = restyle(markdown, byId, 'ieee'); // 본문의 인용과 참고문헌이 함께 바뀐다
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 직접 적은 것, BibTeX, RIS 읽기 | `create`, `parseBibtex`, `parseRis` |
| 학술 검색 | `createScholarSearch`, `openAlex`, `crossref` |
| 같은 자료 합치기 | `isSameWork`, `mergeCitations` |
| 본문의 인용 글과 참고문헌 한 줄 | `formatInText`, `formatReference` |
| 문서에 적힌 인용 찾기 | `readCitationLinks` |
| 인용을 링크로 적기 | `citationLink` |
| 양식 바꾸기, 참고문헌 새로 쓰기 | `restyle`, `writeReferences` |

## 규칙

- 본문의 인용은 흔한 Markdown 링크다. `[(Bae, 2015, p. 3)](#cite-번호?page=3)`. 다른 편집기에서 열어도 글로 읽힌다.
- 링크의 주소가 진짜고 보이는 글은 거기서 만든다. 양식을 바꾸면 글만 바뀐다.
- 참고문헌은 「참고문헌」 제목 아래 목록이다. 본문에 인용한 것만 들어간다. 사람이 손으로 더한 줄은 남긴다.
- 모르는 값은 비운다. 해를 모르면 `n.d.`(한글이면 「연도 미상」)로 적는다.
- 양식은 `citationStyles`에, 검색하는 곳은 `ScholarProvider`로 하나씩 는다.
- 인용 양식은 직접 썼다. 흔한 다섯 종류(논문, 책, 보고서, 웹, 문서)의 뼈대만 맞추고, 편저자나 번역자 같은 드문 항목은 다루지 않는다.
- 검색할 때 바깥으로 나가는 것은 찾는 말뿐이다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter citation-manager dev:page` | 스토리북 열기 (5196) |
| `pnpm --filter citation-manager test` | Node와 Chromium 테스트 |
