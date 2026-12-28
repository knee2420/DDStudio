# pipeline

요청이 이름 있는 단계를 차례로 지나 실제 일에 닿고, 응답이 온 길로 되돌아 나오는 통로입니다. 로그인·등급·한도 같은 검사(거버넌스)와 재기(telemetry)를 여기에 끼웁니다. 자리는 번호가 아니라 이름으로 정하므로 이미 있는 코드를 고치지 않고 중간에 끼울 수 있습니다. 의존하는 패키지가 없고, 화면과 Node 어디서나 돕니다.

```ts
import { createPipeline } from 'pipeline';

const ask = createPipeline<Ask, Answer>({
  name: 'model.ask',
  required: ['login', 'plan'],
  stages: [
    { name: 'login', run: (c, { deny }) => { if (!c.user) deny({ code: 'login.required' }); } },
    { name: 'plan', run: async (c, { deny }) => { if (!(await entitlement.allows(c.user, c.model))) deny({ code: 'plan.required', data: { needs: 'pro' } }); } },
  ],
  handle: (c, { signal }) => model.ask(c.question, signal),
});

const outcome = await ask.run({ user, model, question }, { signal });
if (outcome.status === 'done') show(outcome.response);
if (outcome.status === 'denied') guide(outcome.denial.code);  // 풀리면 run(outcome.context, { from: outcome.stage })
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 차례대로 하기 | `{ name, run(context, { signal, id, stop, deny }) }` |
| 실제 일과 뒤의 단계를 감싸기 (한도 예약, 잠금, 응답 바꾸기) | `{ name, wrap(context, next) }`. `next()`가 응답을 준다 |
| 까닭과 함께 막기 | `deny({ code, message, data })` |
| 빠지면 안 되는 검사 | `required: [이름]` |
| 실제 일 하기 | `handle`. 한 통로로 여러 일을 하려면 `run(context, { handle })` |
| 조금씩 오는 응답이 끝난 뒤에 할 일 | `tapStream(stream, { onItem, onEnd })` |
| 자리 정하기 | `before`, `after`. 이름 하나나 여러 개 |
| 조건에 따라 건너뛰기 | `when(context)` |
| 다시 하기, 시간 제한 | `retry: { times, delayMs, when }`, `timeoutMs` |
| 실패 없이 도중에 마치기 | `stop(reason)` |
| 모든 단계를 재거나 기록하기 | `around(info, next)`. 재는 것은 `telemetry`의 `measureStages`가 해 준다 |
| 실제로 도는 순서 보기 | `stages()` |

## 결과

`run`은 던지지 않고 아래 가운데 하나를 돌려준다. `runOrThrow`는 응답을 돌려주고, 막히면 `DeniedError`를 던진다.

| `status` | 뜻 |
|---|---|
| `done` | 끝까지 갔다. `response`가 응답 |
| `denied` | 검사가 막았다. `denial.code`로 안내를 고른다 |
| `stopped` | 할 일이 없어 도중에 마쳤다 |
| `failed` | 고장. 검사하는 쪽이 고장 난 것도 여기다. 통과시키지 않는다 |
| `cancelled` | 신호로 그만뒀다 |

## 꼭 지나야 하는 단계

- 없으면 돌지 않는다. `when`을 달 수 없다.
- `from`으로 이어서 할 때도 다시 한다. 그 사이 로그아웃했거나 등급이 바뀌었을 수 있다.
- 앞의 단계가 응답을 가로채거나 검사의 실패를 삼켜도, 지나지 않았으면 `failed`로 끝나고 응답은 나가지 않는다.
- 등급과 한도를 판정하는 것은 `entitlement`의 일이다. 단계는 판정을 물어 막거나 통과시키기만 한다.
- 이 통로를 거치지 않고 바로 부르는 것은 막지 못한다. 서버의 자원은 서버가 따로 막아야 한다.

## 알아 둘 것

- 조금씩 오는 응답은 다 오기 전에 `wrap`이 끝난다. 쓴 양을 셈하거나 잠금을 푸는 일은 `tapStream`의 `onEnd`에 건다. 받는 쪽이 읽기를 시작하지 않으면 `onEnd`는 불리지 않는다.
- `from`으로 이어서 하면 `required`가 아닌 앞의 `run` 단계는 건너뛰고, 감싸는 단계는 다시 감싼다.
- 시간 제한은 기다리기를 그만둘 뿐이다. 단계가 `signal`을 보지 않으면 하던 일은 뒤에서 계속된다.
- 자리를 바꾸는 것은 다음 실행부터다. 이미 도는 실행은 시작할 때의 순서를 지킨다.
- 앞 단계의 결과는 `context`에 담아 넘긴다. 되돌려야 하는 일은 `wrap`의 `try`/`catch`에서 한다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter pipeline dev:page` | 스토리북 열기 (5185) |
| `pnpm --filter pipeline test` | Node와 Chromium 테스트 |
| `pnpm --filter pipeline typecheck` / `lint` | 타입 / 층 규칙 검사 |
