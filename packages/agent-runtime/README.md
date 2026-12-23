# agent-runtime

에이전트 하나를 실행하고, 진행 상황을 이벤트로 흘려보냅니다. 화면도 파일 시스템도 모르며, 도구와 승인은 앱이 넣어 줍니다.

- 이벤트: `text` · `tool_call` · `tool_result` · `done` · `error`
- `providers/google-adk`: Google ADK. 불러오는 데 몇 초가 걸려서 처음 실행할 때만 불러온다
- `providers/scripted`: 정해 둔 대로 답하는 가짜. 테스트와 스토리북용
- `testkit`: 새 provider가 지켜야 할 동작 검사

실제 Gemini 호출 테스트는 `GEMINI_API_KEY`가 있을 때만 돌고, 없으면 건너뜁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter agent-runtime dev:page` | 스토리북 열기 |
| `pnpm --filter agent-runtime test` | Node와 Chromium 테스트 |
| `pnpm --filter agent-runtime typecheck` / `lint` | 타입 / 층 규칙 검사 |
