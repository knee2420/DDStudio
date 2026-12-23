# dev-book

우리 패키지들이 함께 쓰는 개발 전용 틀입니다. 앱에는 들어가지 않습니다. 각 패키지는 `devDependencies`로만 가져옵니다.

| 출구 | 하는 일 |
|---|---|
| `.` | `createBook`: `dev/pages/*.page.tsx`를 모아 스토리북 화면을 만든다. `callApi`: 개발 서버의 Node 기능을 부른다 |
| `./server` | `devApi`: 스토리북에서 Node 기능을 쓸 수 있게 Vite에 붙인다 |
| `./vitest` | `bookTests`: `*.test.ts`는 Node, `*.browser.test.tsx`는 Chromium에서 돌린다 |
| `./testing` | `openBook`: 스토리북 화면을 테스트에서 연다 |
| `./checks` | `featurePages`: 기능을 소개하고, 직접 써 보고, 시험을 천천히·한 단계씩·빠르게 돌려 보는 쪽을 만든다. 테스트에서는 `testing`의 `runChecks`로 같은 시험을 돌린다 |
| `./eslint`, `./eslint-probe` | `packageBoundaries`: 층 규칙을 만든다. probe는 그 규칙이 실제로 막는지 테스트한다 |
| `./css-rules` | 디자인 토큰을 쓰지 않은 CSS를 찾는다 |

늦게 불러오는 라이브러리는 `bookTests({ optimizeDeps: [...] })`에 적습니다. 적지 않으면 캐시가 없는 첫 실행에서 화면이 도중에 다시 로드되어 테스트가 실패할 수 있습니다.
