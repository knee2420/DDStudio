# process-host

오래 걸리거나 멈출 수 있는 일을 별도 프로세스에서 돌리고, 죽으면 다시 띄웁니다. 통신은 JSON-RPC(`vscode-jsonrpc`)입니다.

| 출구 | 쓰는 곳 |
|---|---|
| `.` | 타입과 재시작 규칙. Node도 Electron도 모른다 |
| `./node` | Node 자식 프로세스로 띄우기 |
| `./electron` | Electron `utilityProcess`와 MessagePort로 띄우기 (main에서만) |
| `./worker` | 일을 하는 프로세스 안에서 요청 받기 |

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter process-host dev:page` | 스토리북 열기 |
| `pnpm --filter process-host test` | Node와 Chromium 테스트 |
| `pnpm --filter process-host typecheck` / `lint` | 타입 / 층 규칙 검사 |
| `pnpm --filter process-host test:electron` | 실제 Electron에서 확인. Electron 버전을 바꿨을 때 돌린다 |
