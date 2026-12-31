# orchestration

누가 무엇을, 어떤 차례로, 어디를 맡아 할지 정하고 끝까지 돌립니다 (`type: engine`). AI도 파일도 Git도 모릅니다. 일을 하는 법은 `run`으로, 고친 것을 합치는 법은 `workspaces`로 받습니다.

아직 앱에 잇지 않았습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter orchestration dev:page` | 스토리북 (http://localhost:5206) |
| `pnpm --filter orchestration test:node` | 차례, 실패, 겹침, 이어 하기 시험과 씨앗 200개의 험한 시험 |
| `pnpm --filter orchestration test:browser` | 스토리북 화면 → 진짜 엔진 (Chromium) |

## 쓰는 법

```ts
const orchestration = createOrchestration({
  run: (order, context) => askAgent(order, context), // 안 되면 던진다. 돌려주면 된 것이다
  workspaces,                                         // 고치는 일이 받는 사본. 앱이 이어 준다
  save: (state) => disk.write(state),                 // 다 적은 뒤에 다음으로 간다
  decideConflict: (info) => askPerson(info),          // 'again' | 'merge' | 'drop'
});

const run = orchestration.start(
  {
    maxRunning: 4,
    limits: { timeMs: 600_000, spend: { tokens: 200_000 } },
    steps: [
      { id: 'a', kind: 'agent', input, writes: [{ path: '기획', mode: 'edit' }] },
      { id: 'b', kind: 'agent', input, writes: [{ path: '자료', mode: 'whole' }] }, // 폴더째 옮기거나 지운다
      { id: 'sum', kind: 'agent', input, after: ['a', 'b'], evenIfFailed: true },
    ],
  },
  { id: runId },
);
const state = await run.done;                 // 'done' | 'partial' | 'failed' | 'stopped' | 'cancelled'
orchestration.resume(state, { again: ['a'] }); // 안 된 것과 그 결과를 쓰는 일만 다시
```

- `run`을 에이전트와 잇는 본보기는 `agent-runtime/dev/mission.ts`에 있습니다.
- `workspaces`의 본보기는 [dev/memoryFolder.ts](dev/memoryFolder.ts)에 있습니다. 진짜 폴더와 에이전트, 앱이 꺼지는 것까지 이은 본보기는 `background-tasks/dev/workshop`입니다.

## 지키는 규칙

- **틀린 계획은 하나도 시작하지 않는다.** 틀린 곳을 모두 찾아 `PlanError`로 한꺼번에 알린다.
- **안 된 것을 됐다고 하지 않는다.** 하나라도 안 되면 전체는 `done`이 아니다. 안 된 일의 뒤는 하지 않고, 관계없는 일은 끝까지 한다.
- **한도에 닿으면 정말 멈춘다.** 넘으면 도는 것도 멈추고, 딱 맞게 썼으면 새로 시작하지 않는다. 시간은 자리를 쥐고 일한 동안만 센다.
- **고친 것은 한 번에 하나씩 합친다.** 겹친 곳을 한쪽으로 정하지 않는다. `decideConflict`가 없으면 새 모습에서 한 번 다시 하고, 그래도 겹치면 버린다.
- **맡지 않은 곳을 고쳤으면 하나도 합치지 않는다.** 도중에 더 필요하면 `context.widen`으로 묻는다. 서로 기다리게 되면 거절한다.
- **원본에 쓰기 전에 먼저 적는다.** 합치던 도중 꺼지면 같은 것을 다시 합친다. 그래서 `merge`는 두 번 불러도 한 번만 합쳐야 한다.
- **하던 도중 꺼진 일은 처음부터 다시 한다.** 두 번 하면 안 되는 일에는 `once`를 적는다. 다시 하지 않고 실패로 남긴다.
- **경로는 대소문자를 가리지 않는다.** 그런 디스크가 많아서다. 가리는 디스크에서는 다른 두 파일을 겹친 것으로 볼 수 있다.

## 맡지 않는 것

- 모델을 바꿔 다시 부르기는 `agent-runtime`, 오래 걸리는 도구를 다시 하고 저장하기는 `background-tasks`, 견주고 합치기는 `version-control`이 맡습니다.
- 도중에 더한 일(`context.add`)이 무엇을 고쳐도 되는지는 묻지 않습니다. 권한은 앱이 봅니다.
