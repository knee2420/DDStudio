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
- 단추·입력·선택 목록·탭·접는 칸·막대는 `design-kit`의 부품을 쓴다. `<button>` 같은 태그를 직접 쓰면 `scripts/check-ui-elements.mjs`에 걸린다. 맞는 부품이 없으면 `design-kit`에 더한다.
- 앱의 층은 base ← platform ← editor ← workbench ← sessions ← code 로만 쌓인다.

## 에이전트만 쓰는 것

도는 곳(`common`, `browser`, `node`, `electron-main`) 바로 아래의 `agent/`에 둔다.

```
contrib/files/
  common/   explorer.ts               common/agent/   agentFiles.ts
  browser/  files.contribution.ts     browser/agent/  agentFiles.ts
  node/     files.host.contribution.ts  node/agent/   fileTools.ts, workspaceTools.ts
```

- 가르는 기준은 누가 쓰느냐다. 사람의 화면도 쓰면 `agent/` 밖, 에이전트만 쓰면 안.
- `agent/` 밖의 코드는 `agent/`를 모른다. 불러오는 것은 `*.main.ts`가 한다. 에이전트와 일하는 층인 `sessions`는 아래층의 것을 써도 된다.
- `registerAgentTool`은 `node/agent/`에서만 부른다.
- 도구는 얇게 둔다. 사람도 하는 일이면 본체는 `node/`에 하나만 두고 도구가 그것을 부른다. 같은 일을 `agent/`에 다시 짜지 않는다.
- `platform/agentTasks`처럼 에이전트를 돌리는 서비스와, 따로 뜨는 에이전트 프로세스의 `*.agent.contribution.ts`는 이 폴더와 상관없다.

## 검사

- 규칙은 `.dependency-cruiser.cjs`, 패키지마다의 `eslint.config.js`, `scripts/check-*.mjs`에 있다.
- 검사에 걸리면 코드를 고친다. **통과시키려고 규칙을 풀거나 예외를 더하지 않는다.** 규칙이 틀렸다고 보이면 먼저 사용자에게 묻는다.
- 「패키지는 앱을 모른다」에는 예외 목록이 없다. 새로 만들지 않는다.
- 고칠 때는 관련된 것만 돌린다. 커밋하기 전에는 `pnpm lint`, `pnpm typecheck`, `pnpm test`를 한 번 돌린다.
