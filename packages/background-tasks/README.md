# background-tasks

오래 걸리는 도구의 등록소 (`type: engine`)입니다. 도구를 등록해 두면 일을 맡기고 번호를 바로 받습니다. 여러 항목을 뒤에서 함께 돌리고, 모두 끝나면 맡긴 쪽을 한 번 깨웁니다.

화면도 Node도 모릅니다. 프로세스는 `places`로, 디스크는 `store`로 받습니다. 앱에서는 `apps/desktop/src/platform/backgroundTasks`가 켭니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter background-tasks dev:page` | 스토리북 (http://localhost:5204) |
| `pnpm --filter background-tasks test:node` | 시나리오 시험과 층 규칙. 진짜 HTTP 서버, 프로세스, SQLite를 쓴다 |
| `pnpm --filter background-tasks test:browser` | 스토리북 화면 → 진짜 작업 흐름 (Chromium) |

## 쓰는 법

```ts
const tasks = createBackgroundTasks({
  resources: { network: 8, cpu: 2, model: 2 }, // 자원마다 동시에 쓸 수 있는 수
  store,                                       // 없으면 앱을 끌 때 사라진다
  places: { worker },                          // process-host 풀 등
});
tasks.register(webRead);   // 종류를 모두 등록한 뒤
await tasks.open();        // 남은 일을 이어서 한다

const job = await tasks.submit({ kind: 'web.read', input: { urls }, owner: conversationId });
tasks.onFinished((job) => wake(job.owner, job));
await tasks.rerun(job.id, keys); // 안 된 것만
await tasks.stop(job.id);        // 딸린 작업까지. 실제로 멈춘 뒤에 끝난다
```

`process-host`와 `local-store`를 잇는 본보기는 `dev/world/places.ts`와 `dev/world/diskStore.ts`에 있습니다.

`web-crawler`와 `agent-runtime`을 잇는 본보기는 `dev/world/crawlKinds.ts`와 `dev/world/agents.ts`입니다. 메인이 보조에게, 보조가 크롤러에게, 크롤러가 쪽마다 일을 맡깁니다. 스토리북의 「에이전트와 웹」에서 흉내와 진짜 에이전트를 바꿔 가며 돌릴 수 있습니다. 자동 시험은 늘 흉내를 씁니다.

## 지키는 규칙

- **자리는 필요한 것을 한꺼번에 잡는다.** 일부만 쥔 채 기다리지 않는다. 딸린 작업이나 사람의 답을 기다리는 동안(`ctx.wait`, `ctx.ask`, 엔진 밖의 일이면 `ctx.rest`)에는 자리를 내놓는다.
- **저절로 다시 하는 것은 잠깐의 실패뿐이다.** 종류에 `retry`가 있고 `TaskError`의 `temporary`가 참일 때만 한다. 나머지는 까닭을 남기고, 다시 할지는 맡긴 쪽이 정한다.
- **멈춤은 실제로 멈춘 뒤에 표시한다.** 앱 안에서 도는 일은 강제로 끝낼 수 없다. 그럴 때는 `stopping`으로 두고 `overdue`로 알린다. 강제로 끝내야 할 일은 `place`에서 돌린다.
- **묶음의 간격은 시작할 때 정한다.** `group.gapMs`에 함수를 주면 그때마다 묻는다. 사이트가 요청 간격을 나중에 알려 주어도 따른다.
- **물음에는 `detail`을 붙일 수 있다.** 화면이 알맞은 단추를 그릴 때 쓴다. 실패에도 `TaskError`의 `detail`로 다음 일을 고를 값을 싣는다.
- **지나간 상태는 `onMove`로 모두 알린다.** 화면은 모아서 알리는 `onChange`로 그리고, 재거나 적어 둘 때는 `onMove`와 `onOverdue`를 쓴다.
- **`continue`인 일은 두 번 돌 수 있다.** 하던 도중 앱이 꺼지면 그 항목을 처음부터 다시 한다. 두 번 하면 안 되는 일은 `mark`로 적는다.
- **믿을 수 없는 코드는 격리된 곳에서만 돈다.** `sandbox`를 적은 종류는 `isolated: true`인 `place`가 없으면 거절한다. `dev`의 흉내는 네트워크를 막지 못하므로 앱에서 쓰지 않는다.

`orchestration`, `version-control`, `filesystem`, `agent-runtime`까지 이은 본보기는 `dev/workshop`입니다. 여러 에이전트와 사람이 진짜 폴더를 함께 고치고, 시험(`test/workshop.test.ts`)은 그 프로세스를 아무 때나 강제로 끕니다. `FROM`과 `SEEDS`로 더 많이 돌립니다.

## 앱에 이을 때

- 작업 표는 앱의 DB에 있다(`background_jobs`, `background_results`). 종류는 `IBackgroundTasksHostService.registerKind`로 기능이 켜질 때 등록한다.
- 시작, 기다림, 다시 하기, 멈춤, 쓰는 자리는 앱의 `taskMeter.ts`가 telemetry의 `tasks`에 남긴다.
- `sandbox`를 뺀 종류의 `run`은 앱과 같은 권한으로 돈다. 종류는 앱이 등록하는 것만 받는다.
- 작업별 비용 한도, 같은 문서를 함께 고치는 것 알리기, 출력에서 열쇠 가리기는 아직 없다.
