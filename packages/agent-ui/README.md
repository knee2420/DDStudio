# agent-ui

에이전트와 대화하는 화면입니다. `agent-runtime`을 가져오지 않고 같은 모양의 `AgentPort`를 받으므로, 앱이 IPC로 이어 줍니다.

- `.`: React 없이 쓰는 상태와 명령
  - `createConversation(port, saved?)`: 보내기·멈추기·승인, 다시 만들기·고쳐 보내기(갈래), 실행 중에 보낸 메시지 줄 세우기
  - `createConversationList({ load, createId, saved? })`: 여러 대화. 다른 대화를 보는 동안에도 계속 일한다
- `./react`: `AgentUiProvider`, `AgentThread`(대화·승인·입력창), `ConversationListPanel`, `AgentModal`(구석에 뜨는 창), `TaskPanel`(도구 기록), `ApprovalBar`

화면의 뼈대와 동작은 `@assistant-ui/react`, 디자인은 `design-kit`입니다. `@assistant-ui/react`는 0.x라 `src/ui` 안에서만 씁니다.

답변은 `@assistant-ui/react-streamdown`으로 Markdown(표·코드·목록·링크)을 꾸며 보입니다. 사용자가 쓴 글은 쓴 그대로 보입니다. `@streamdown/cjk`는 한글 조사가 붙은 굵은 글씨를 바르게 읽게 합니다.
웹에 있는 그림은 저절로 불러오지 않고 링크로 보입니다. 에이전트가 읽은 문서에 속아 그림 주소에 정보를 실어 보내는 것을 막기 위해서입니다. 코드 색, 수식, 그림표(mermaid)는 넣지 않았습니다.

`/` 명령, `@` 언급, 갈래 이동 알림은 assistant-ui가 실험 기능으로 표시한 것(`unstable_`)을 쓰므로 버전을 올릴 때 먼저 확인합니다.

## 앱이 끼울 수 있는 것

- `AgentUiProvider`: `renderTool`(도구 한 줄), `takeExtra`·`renderExtra`(메시지와 함께 들고 다닐 앱의 것), `renderReplyFooter`(답변 아래)
- `AgentThread`: `empty`, `aboveComposer`(물음처럼 늘 보여야 하는 것), `top`·`tools`(입력창 안), `onFiles`(파일을 앱이 맡기)
- `AgentPort.steer`: 있으면 줄 선 말의 「지금 보내기」가 일을 멈추지 않고 전한다. 전하지 못하면 줄로 돌아간다
- `createConversation(port, 약속)`: 저장해 둔 대화를 나중에 채운다. 그동안은 `loading`이라 보낼 수 없다

## 앱이 이을 것

- `requestApproval`을 `agent-runtime`의 승인 자리에 넘깁니다. 멈추면 기다리던 승인은 거절이 됩니다.
- `run(prompt, context)`의 `context.rewound`가 true면 에이전트의 기억을 `context.history`에 맞춰 되돌려야 합니다. 다시 만들기, 고쳐 보내기, 이전 답에서 이어 가기에서 생깁니다. 지금의 `agent-runtime`은 아직 이 값과 첨부·인용을 받지 않습니다.
- 저장하려면 `getState()`의 `tree`, `headId`, `tools`를 두었다가 `createConversation`의 두 번째 값으로 넘깁니다. 대기 줄과 쓰다 만 글은 저장되지 않습니다.
- 답변의 링크는 새 창으로 엽니다(`target="_blank"`). Electron에서는 앱이 `setWindowOpenHandler`로 받아 기본 브라우저로 넘겨야 합니다.
- 받아쓰기 엔진은 들어 있지 않습니다. `dictation`으로 넘깁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter agent-ui dev:page` | 스토리북 열기. 기능 묶음 14쪽에 직접 돌려 보는 시험이 있다. 속도는 「천천히」「한 단계씩」「빠르게」 중에서 고른다 |
| `pnpm --filter agent-ui test` | Node와 Chromium 테스트. 스토리북의 시험도 함께 돌린다 |
| `pnpm --filter agent-ui typecheck` / `lint` | 타입 / 층 규칙 검사 |
