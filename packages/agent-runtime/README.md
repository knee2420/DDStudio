# agent-runtime

에이전트 하나를 실행하고, 진행 상황을 이벤트로 흘려보냅니다. 화면도 파일 시스템도 모르며, 도구와 승인은 앱이 넣어 줍니다.

- 이벤트: `text` · `thought` · `tool_call` · `tool_result` · `usage` · `done` · `error`
- 앞 대화(`history`)는 부르는 쪽이 준다. 주면 provider가 스스로 기억한 것은 쓰지 않는다
- 도는 중에 더한 말(`steer`)은 다음 도구를 마친 뒤 모델에 간다. ACP는 답 하나를 마친 뒤에 간다
- `onExchange`를 주면 모델 쪽과 오간 것을 원문으로 보여 준다. 문서의 글이 들어 있으니 맞게 도는지 살필 때만 쓴다. ADK는 ADK에 넘긴 것까지, ACP는 규약으로 오간 것까지다
- `providers/google-adk`: Google ADK. 불러오는 데 몇 초가 걸려서 처음 실행할 때만 불러온다
- `providers/direct-api`: OpenAI 방식으로 답하는 서버. 받으면서 흘려보내고 도구를 되풀이해 부른다
- `providers/acp`: ACP로 말하는 다른 에이전트. 이름, 모델, 남은 양도 읽는다. 남은 양을 따로 둔 명령으로만 알려 주는 프로그램(`agy usage --json`)은 `node`의 `readUsageByCommand`가 읽는다
  - AI 계정: `inspectAcpAccount`(어느 계정인지, 어떻게 로그인하는지), `signInAcpAccount`, `signOutAcpAccount`. 로그인은 에이전트가 스스로 하고 토큰은 우리에게 오지 않는다. 방법이 비어 있으면 그 프로그램에서 직접 하라고 안내한다. 이름과 메일은 기록에 남기지 않는다
- 여럿을 차례와 한도에 맞게 돌리는 일은 `orchestration` 패키지가 맡는다. 둘을 잇는 본보기는 [dev/mission.ts](dev/mission.ts)에 있다
- `node`: Node에서만 도는 것. 그 에이전트를 프로그램으로 띄우고, 우리 도구를 MCP로 내놓는다
- `providers/scripted`: 정해 둔 대로 답하는 가짜. 테스트와 스토리북용
- `testkit`: 새 provider가 지켜야 할 동작 검사

실제 Gemini 호출 테스트는 `GEMINI_API_KEY`가 있을 때만 돌고, 없으면 건너뜁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter agent-runtime dev:page` | 스토리북 열기 |
| `pnpm --filter agent-runtime test` | Node와 Chromium 테스트 |
| `pnpm --filter agent-runtime typecheck` / `lint` | 타입 / 층 규칙 검사 |
