# telemetry

걸린 시간, 로그, 값, 사용 기록을 한곳에 모아 정한 곳에 남깁니다. 시간을 재고 잇는 일은 OpenTelemetry가 하고, 이 패키지는 쓰기 쉬운 API, 동의, 가리기, 남길 곳을 더합니다.

| 출구 | 쓰는 곳 |
|---|---|
| `.` | 재기, 로그, 가리기, 남길 곳, 이름의 등록표, 기준 견주기, 최근 30초, 모아 보기. 화면과 Node 어디서나 |
| `./agent` | 하네스 재기: 에이전트, 모델, 도구, 승인, 평가 |
| `./browser` | 화면이 멈칫한 일, 반응 시간, 그리는 간격, 받는 곳이 없는 오류 |
| `./node` | 파일에 남기기, CPU와 메모리, 묶음과 CPU 프로파일 저장, ADK처럼 스스로 재는 라이브러리 잇기 |
| `./react` | 잰 것을 보는 화면 `TraceView`, `SummaryTable` |

## 쓰는 법

```ts
const telemetry = createTelemetry({
  service: 'agent',
  context: asyncContext(),                                  // Node에서만 (telemetry/node)
  sinks: [
    createFileSink({ file, process: [redact()] }),          // 이 컴퓨터에
    createOtlpSink({ url, allowed: () => agreed, process: [redact({ allow: ['blocks'], messages: 'drop' })] }), // 동의했을 때만 밖으로
  ],
});

const blocks = telemetry.measure('parse', { attributes: { size } }, () => parse(text)); // 바로 끝나도, 기다려도 된다
telemetry.log.error('열지 못했습니다', error);
```

pipeline의 모든 단계 재기:

```ts
const stages = measureStages(telemetry);
pipeline.around(stages.around);                  // 단계마다 저절로
pipeline.run(context, { origin: measurement });  // 부른 쪽의 흐름에 잇기
stages.of(tools.id)?.measure('markdown', work);  // 단계 안을 더 잘게
```

다른 프로세스와 잇기:

```ts
telemetry.measure('send', (m) => ipc.call('run', { ...input, carrier: m.carrier() })); // 보내는 쪽
telemetry.measure('run', { parent: carrier }, work);                                   // 받는 쪽
telemetry.receive(records);                                                            // 잰 것을 한곳으로
```

하네스 재기:

```ts
installGlobalTracing(telemetry); // ADK가 스스로 재는 모델, 도구, 토큰 수가 들어온다
const agent = measureAgent(telemetry);
await agent.step('approval', () => askPerson()); // ADK가 모르는 일. context, rules, queue, compaction …
recordEvaluation(measurement, { name: '원문과 견주기', score: 0.9, round: 2 });
summarizeAgentRun(records, traceId); // 모델, 도구, 사람을 기다린 시간과 토큰 수
```

## 느려진 때를 잡기

```
화면   재서 보내기만 한다 ─────┐
본체   잰다 ───────────────┤
                         ▼
        들어오는 문: 가리기, 조건(커밋, 켠 번호) 적기. 여기서 한 번만
                         ├─ 파일 (파트마다)
                         ├─ 최근 30초 (메모리)
                         └─ 기준 견주기 → 사건 → 심각하면 앞뒤를 captures에
```

```ts
const recorder = createFlightRecorder();
const telemetry = createTelemetry({ service: 'main', process: [redact(), stamp], sinks: [files, recorder.sink] });
const captures = createCaptureStore({ folder, telemetry });               // 묶음 10개, 프로파일 5개까지만 둔다
const capture = createIncidentCapture({ recorder, captures });            // 1분에 한 번까지
telemetry.addSink(createBudgetWatcher(telemetry, { signals, onIncident: capture.onIncident }));

const often = createAggregator(telemetry);                                // 자주 일어나는 일
often.observe('render.commit_ms', ms, { by: { id }, about: { phase } });  // 2초마다 한 줄. by마다 따로 모은다
```

- **이름의 등록표(`Signal`)가 뜻, 모양, 기준을 정한다.** 새 값은 한 줄을 더한다. 흔한 것은 `BASE_SIGNALS`에 있다.
- **한 이름은 한 모양이다.** `point`(한때의 값), `window`(모은 것. 대표값은 p95, 개수와 최대는 `window`에), `count`(횟수). 섞으면 견줄 수 없다.
- `at`은 끝난 때가 아니라 **시작한 때**이고, `durationMs`는 이어진 길이다. 그래서 겹친 일을 찾을 수 있다.
- 브라우저는 멈춤 하나를 두 가지로 알려 준다. 겹치는 것은 하나로 본다.
- 컴퓨터가 잠든 시간은 `process.asleep_ms`로 따로 남긴다. 멈춤으로 세지 않는다.
- 그리는 간격은 사람이 쓰는 동안만 잰다. 가만히 두면 멈춘다.
- CPU 프로파일은 만들어진 그대로라 이 컴퓨터의 코드 경로가 들어 있다. 밖으로 보내지 않는다.

## 남길 곳 만들기

`{ id, write(records) }`만 있으면 됩니다. `kinds`, `minLevel`, `allowed`, `process`, `batchSize`, `flushMs`, `queueSize`는 고를 수 있습니다. 쓰기가 느리거나 실패해도 앱은 기다리지 않습니다. 실패하면 간격을 늘려 다시 쓰고, 자리가 차면 오래된 것부터 버립니다. 버린 수는 `status()`에 있습니다.

## 알아 둘 것

- **화면에서는 받은 `measurement`로 안쪽을 잰다.** 브라우저에는 `await` 뒤에 어디 안이었는지 기억하는 기능이 없다. Node는 `asyncContext()`가 기억한다.
- **`redact()`는 글 속의 문서 이름을 알아보지 못한다.** 경로, 메일, 주소, 열쇠, 에이전트와 나눈 글만 가린다. 밖으로 보낼 때는 `allow`와 `messages: 'drop'`을 쓴다.
- 가리다가 실패한 기록은 가리지 않은 채로 남기지 않고 버린다.
- `createOtlpSink`는 걸린 시간과 로그만 보낸다. 값(metric)과 사용 기록은 보내지 않는다.
- `installGlobalTracing`은 프로세스마다 한 번, ADK를 불러오기 전에 부른다.
- 에이전트 기록의 이름은 OpenTelemetry GenAI 규약을 따른다. 아직 확정 전이라 이름은 `src/agent/agentMeasures.ts` 한 파일에만 둔다.
- Sentry와 PostHog는 넣지 않았다. 쓰기로 하면 남길 곳으로 더한다.

## 편집기 재기

스토리북의 「편집기 재기」가 `editor-blocknote`로 문서를 열고 글자를 넣으며 길이별로 잽니다 (`dev/editor`). 편집기를 고치기 전과 후에 같은 조건으로 재서 견줍니다.

- 창을 보이게 두고, 다른 무거운 일을 멈추고 잽니다. 창이 가려지면 화면을 그리지 않아 잴 수 없습니다.
- 개발 서버의 값이라 완성된 앱보다 느립니다. 어느 일이 큰 몫인지와 길어질 때 얼마나 늘어나는지를 봅니다.
- 글자는 편집기에 바로 넣습니다. 자판과 한글 조합에 드는 시간, 파일을 읽는 시간은 들지 않습니다.

## 앱에 단 모양

`apps/desktop`은 개발 서버(`pnpm dev`)로 켜거나 `--telemetry`를 붙여 켰을 때만 잰다. 아니면 재는 도구를 불러오지 않고, 하던 일만 그대로 한다. 화면은 보내기만 하고, 가리고 견주고 남기는 일은 본체의 `telemetryHostService` 한 곳에서 한다.

```
%APPDATA%/DDStudio/telemetry/
  app/ workspace/ editor/ files/ commands/ ipc/ web/
  render/ process/ features/ storage/ index/ …         이름의 첫마디가 폴더다
  incidents/ 기준을 넘은 일
  captures/  심각했던 때의 앞뒤 30초와 CPU 프로파일. 오래된 것부터 지운다
  errors/    모든 실패. 잰 것이면 제 파트에도 있다
  other/     파트를 정하지 않은 이름
```

- 값의 등록표는 `platform/telemetry/common/signals.ts`의 `APP_SIGNALS`다. 등록하지 않은 이름을 남기면 시험이 막는다.
- 자주 일어나는 일은 `ITelemetryService.observe`와 `count`, 한때의 값은 `metric`으로 남긴다.
- `Ctrl+Shift+Alt+P`로 요즘의 상태를 보고, 직전 30초와 CPU 프로파일을 저장한다.
- 파트와 크기의 등록표는 `platform/telemetry/common/telemetry.ts`의 `TELEMETRY_PARTS`다. 새 파트는 한 줄을 더한다.
- 줄 맨 앞의 `time`은 이 컴퓨터의 시간으로 적은 `at`이다. 사람이 읽으라고 적은 것이고, 읽어 들일 때는 버린다.
- 줄마다 `commit`(커밋하지 않은 것이 있으면 끝에 `+`), `run`(켠 번호), `build`(`dev`, `built`)가 있다.
- 시작과 끝이 다른 곳에 있는 일(앱 켜기, 폴더 바꾸기, 문서 열기)은 `ITelemetryService.flows`로 잇는다. 1분이 지나도 끝을 알려 주지 않으면 그만둔 것으로 남는다.
- 화면에서 `await` 뒤에 부른 통신은 흐름에 붙지 않고 따로 남는다. 붙이려면 `flows.within(이름표).measure(…)`로 감싼다.
- 개발 서버에서는 React StrictMode가 화면을 두 번 만들어 `editor.create`와 `editor.mount`도 두 번 나온다. 실제 속도는 빌드한 앱으로 잰다.
- **재지 않을 때도 실패는 `logs/main.log`에 남는다.** 화면의 오류(같은 것은 세 번까지), 에이전트 본체의 오류, 갑자기 끝난 프로세스, 답하지 않는 화면, 켠 기록. 이 컴퓨터에만 있다.
- 시킨 일은 `agent.run`과 `tasks.job`의 `session`으로 한 세션의 것끼리 잇는다. 대화를 거치지 않고 바로 물은 것은 `agent.ask`다. 시킨 말, 답, 문서 이름은 남기지 않는다.
- 에이전트의 도구(`agent.tool.*`)에는 주고받은 글자 수(`input_chars`, `output_chars`), 연산의 종류와 개수(`operation_kinds`, `table_changes`), 그 안에서 문서 엔진을 부른 횟수·시간·글자 수(`engine_read_ms` 등)가 있다. 화면에 반영한 일은 그 아래의 `agent.edit.*`이다.
- `agent.model`은 모델을 한 번 부를 때마다 한 줄이다. `context_tokens`는 그때 대화에 쌓인 양이다. 단계로 나눠 주지 않는 에이전트는 부탁 하나의 합계를 한 줄로 남기고 `whole_turn`을 단다. 이때의 시간에는 도구가 쓴 시간도 들어 있다.
- 문서 엔진 전체는 `editor.engine_ms`로 2초씩 모은다. 본체와 화면이 같은 이름이고 `service`로 가른다.
- 스토리북의 「앱이 남긴 기록」에 `telemetry` 폴더를 넣으면 흐름과 이름별 시간으로 보인다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter telemetry dev:page` | 스토리북 열기 (5186) |
| `pnpm --filter telemetry test` | Node와 Chromium 테스트 |
| `pnpm --filter telemetry typecheck` / `lint` | 타입 / 층 규칙 검사 |
