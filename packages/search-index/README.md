# search-index

폴더 안의 글을 한 번만 읽어 **찾는 말의 조각, 링크, 제목, 태그**를 뽑아 두는 엔진입니다. 본문 찾기, 백링크, 이름 바꿀 때 링크 고치기가 모두 이 색인 하나를 씁니다.

원본은 언제나 파일입니다. 색인은 지워도 파일에서 다시 만듭니다. 파일을 읽는 일과 색인을 담는 일은 밖에서 넣어 주므로, 의존하는 패키지가 없고 디스크 없이 시험합니다.

```ts
import { createMemoryStore, createSearchIndex, markdownExtractor, rewriteLinks } from 'search-index';

const index = createSearchIndex({
  files: { list, read },                 // 파일의 경로와 도장(고친 때와 크기), 글
  store: createMemoryStore(),            // 앱은 local-store의 표에 담는다
  extractorFor: (path) => (path.endsWith('.md') ? markdownExtractor : null),
  createResolver,                        // [[이름]]이 어느 파일인지 정하는 규칙
  version: '1',                          // 뽑는 법을 바꾸면 올린다
});
await index.open();
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 본문에서 찾기 | `search({ text, matchCase, limit, accepts, texts })` |
| 찾기 칸에 적은 말로 찾기 | `query({ text })`. 낱말은 모두 든 글만, `-뺄말`, `"그대로"`, `tag:` `path:` `file:` |
| 쓰인 태그 | `tags()` |
| 이 글을 이은 글, 이 글이 이은 글 | `backlinks(path)`, `links(path)` |
| 색인이 덜 되었을 때 된 만큼 먼저 | `backlinks(path, { partial: true })`. `links`, `allLinks`, `brokenLinks`, `tags`도 같다. 더 찾으면 `onDidChangeLinks`로 알린다 |
| 끊긴 링크, 태그 | `brokenLinks()`, `tagged(tag)` |
| 바뀐 파일 다시 보기 | `refresh(paths)` |
| 이름을 바꾸면 고칠 곳 | `planMove(moves)`로 계획하고 `rewriteLinks(text, extract, replace)`로 고친다 |
| 새 문법의 링크와 태그 | `createTextExtractor({ links: [/…(?<target>…)/], tags: [/…(?<tag>…)/], markdown })` |

## 알아 둘 것

- **빠뜨리지 않습니다.** 색인은 맞을 만한 파일을 좁히기만 하고, 줄은 파일을 읽어 찾습니다. 아직 뽑지 못한 파일은 직접 읽습니다.
- **한글은 두 글자부터** 색인을 씁니다. 붙여 쓴 "봄계획"에서 "계획"이 나옵니다. 한 글자는 모든 파일을 읽습니다.
- **이름이 바뀌면** 그 이름을 적었을 수 있는 링크만 다시 잇습니다. `linkKeys`로 링크의 글과 파일에서 이름 열쇠를 뽑아 주어야 하고, 없으면 모두 다시 잇습니다.
- **링크는 옮긴 뒤에 다른 파일을 가리키게 될 것만** 고칩니다. 이름으로 이은 링크는 폴더를 옮겨도 그대로 둡니다.
- 뜻으로 찾는 것은 아직 없습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter search-index dev:page` | 스토리북 열기 (5191) |
| `pnpm --filter search-index test` | Node와 Chromium 테스트 |
| `pnpm --filter search-index typecheck` / `lint` | 타입 / 층 규칙 검사 |
