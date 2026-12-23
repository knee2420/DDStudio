# process-host

오래 걸리거나 멈출 수 있는 일을 별도 프로세스에서 돌리고, 죽으면 다시 띄웁니다. 통신은 JSON-RPC(`vscode-jsonrpc`)입니다.

| 출구 | 쓰는 곳 |
|---|---|
| `.` | 호스트, 풀, 재시작 규칙, 타입. Node도 Electron도 모른다 |
| `./node` | Node 자식 프로세스로 띄우기 |
| `./electron` | Electron `utilityProcess`와 MessagePort로 띄우기 (main에서만) |
| `./worker` | 일을 하는 프로세스 안에서 요청 받기 |

## 쓰는 법

앱이 하나만 띄우려면 `createProcessHost`, 여러 일을 나눠 돌리려면 `createProcessPool`을 씁니다.

```ts
const pool = createProcessPool({ launch: electronProcess({ electron, modulePath }), size: 3, maxQueue: 50 });
const result = await pool.run('summarize', { path }, { signal, timeoutMs: 600_000, onProgress: show });
```

```ts
// modulePath가 가리키는 파일
serveProcess({
  summarize: async ({ path }, { signal, progress }) => { /* signal.aborted를 확인하며 일한다 */ },
});
```

- **취소·시간 초과**: 일이 실제로 멈춘 뒤에 답한다. `cancelGraceMs`(기본 2초) 안에 안 멈추면 프로세스를 강제로 끝내고 `error.forced`가 `true`다. 그 프로세스의 다른 요청도 함께 실패하므로, 서로 영향을 주면 안 되는 일은 풀에 맡긴다.
- **건강 검사**(`health`, 기본 꺼짐): 답이 없으면 멈춘 것으로 보고 다시 띄운다. 오래 막는 계산은 `mayBlockMs`로 미리 알린다.
- **제한 시간**: 요청은 기본 30초다. 에이전트처럼 긴 일은 `timeoutMs`를 늘리거나 `false`로 준다.
- **죽은 이유**: `error.output`에 마지막 출력 20줄이 있다. 화면이나 로그에 남기기 전에 비밀값이 섞이지 않았는지 살핀다.
- **다시 하기**: 자동으로 하지 않는다. 두 번 해도 되는 일인지는 맡긴 쪽만 안다.
- 할 일을 디스크에 남기는 것은 `local-store`의 작업 대기열이 맡는다. 풀의 대기 줄은 앱을 끄면 사라진다.
- macOS·Linux에서는 앱이나 작업자가 강제로 끝날 때 작업자가 띄운 프로그램이 남을 수 있다. 지금은 Windows에서만 확인했다.

## 외부 프로그램과 스레드 (`process-host/node`)

| 함수 | 바탕 패키지 | 하는 일 |
|---|---|---|
| `findCommand` · `runCommand` | execa | `claude`, `python` 같은 프로그램을 찾아 실행하고 입출력으로 대화한다. 취소하면 딸린 것까지 끝낸다 |
| `createThreadPool` | piscina | 짧고 무거운 계산을 스레드에 나눈다 |
| `inspectTree` | pidtree, pidusage | 딸린 프로그램과 CPU·메모리 사용량. Windows에서는 1초 넘게 걸린다 |
| `killTree` | 운영체제 기능 | 딸린 프로그램까지 끝낸다 |

`runCommand`는 격리하지 않는다. 실행한 프로그램은 사용자와 같은 권한으로 돈다.

## 시험 더하기

`dev/scenarios.ts`에 상황을 하나 더하면 스토리북의 "사고 대응 시험"과 자동 테스트에 함께 들어간다. 패키지의 기능은 `dev/packageChecks.ts`에, 패키지 소개는 `dev/packageInfo.ts`에 더한다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter process-host dev:page` | 스토리북 열기 |
| `pnpm --filter process-host test` | Node와 Chromium 테스트 |
| `pnpm --filter process-host typecheck` / `lint` | 타입 / 층 규칙 검사 |
| `pnpm --filter process-host test:electron` | 실제 Electron에서 확인. Electron 버전을 바꿨을 때 돌린다 |
