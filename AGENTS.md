# DDStudio에서 코드를 고칠 때

VS Code처럼 층을 나누고, 지켜졌는지는 자동 검사가 본다. 아래는 검사가 다 잡지 못하는 것까지 포함한 규칙이다.

## 패키지와 앱

| 자리 | 앱의 것(`contracts`, 앱 이름, 프롬프트 문구, 전용 Markdown 문법) |
|---|---|
| `packages/*/src` | 쓰지 않는다. 다른 앱에서도 말이 되는 공통 부분만 둔다 |
| `packages/*/dev`(스토리북), `test` | 마음껏 쓴다. 앱에 어떻게 이어 붙이는지 실제 모양으로 보인다 |
| `apps/desktop` | 패키지와 앱의 규칙을 이어 붙인다 |

- 화면과 저장만 뺀다고 공통 패키지가 되지 않는다. 이 제품에만 있는 기능은 `apps/desktop`의 `contrib`에 둔다.
- 패키지끼리는 서로 모른다. 함께 쓰는 것은 `design-kit`뿐이다.
- 앱의 층은 base ← platform ← editor ← workbench ← sessions ← code 로만 쌓인다.

## 검사

- 규칙은 `.dependency-cruiser.cjs`, 패키지마다의 `eslint.config.js`, `scripts/check-*.mjs`에 있다.
- 검사에 걸리면 코드를 고친다. **통과시키려고 규칙을 풀거나 예외를 더하지 않는다.** 규칙이 틀렸다고 보이면 먼저 사용자에게 묻는다.
- 「패키지는 앱을 모른다」에는 예외 목록이 없다. 새로 만들지 않는다.
- 고칠 때는 관련된 것만 돌린다. 커밋하기 전에는 `pnpm lint`, `pnpm typecheck`, `pnpm test`를 한 번 돌린다.
