# agent-ui

에이전트와 대화하는 화면입니다. `agent-runtime`을 가져오지 않고 같은 모양의 `AgentPort`를 받으므로, 앱이 IPC로 이어 줍니다.

- `.`: `createConversation(port)`. React 없이 쓰는 상태와 명령(보내기·멈추기·승인·거절)
- `./react`: `AgentUiProvider`, `AgentThread`(대화·승인·입력창), `TaskPanel`(도구 기록)

`requestApproval`을 `agent-runtime`의 승인 자리에 넘깁니다. 멈추면 기다리던 승인은 거절이 됩니다.
`@assistant-ui/react`는 0.x라 `src/ui` 안에서만 씁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter agent-ui dev:page` | 스토리북 열기 |
| `pnpm --filter agent-ui test` | Node와 Chromium 테스트 |
| `pnpm --filter agent-ui typecheck` / `lint` | 타입 / 층 규칙 검사 |
