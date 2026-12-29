# inline-completion

커서 뒤에 이어 쓸 글을 **언제 부탁하고 언제 버릴지** 정합니다. 어느 편집기에 그리는지, 어느 모델이 쓰는지는 모릅니다. 의존하는 패키지가 없고 화면과 Node 어디서나 돕니다.

```ts
const completion = createInlineCompletion({
  request: (place, { signal, instruction }) => ask(place, instruction, signal),
  show: (text) => (text === null ? editor.hide() : editor.show(text)),
});
completion.moved(readPlace());          // 글이나 커서가 바뀔 때마다. 조합 중이면 null
completion.ask(readPlace());            // Alt+\ 처럼 지금 바로
completion.ask(readPlace(), '더 간결하게'); // 보이는 제안을 다듬기
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 멈추면 저절로 부탁하기 | `auto: () => boolean`. 끄면 `ask`로만 부탁한다 |
| 얼마나 멈추면 부탁할지 | `delayMs` (처음 600ms) |
| 지금 형편 보기 | `getState()`, `subscribe()`. `idle` `waiting` `asking` `shown` `failed` |
| 받거나 버린 것 알리기 | `accepted()`, `dismissed()` |

## 규칙

- 새 글자가 들어오면 앞의 부탁은 버린다. 늦게 온 답은 보이지 않는다.
- 받은 제안과 같은 글자를 치고 있으면 다시 부탁하지 않고 남은 글을 보인다.
- 한 번 버린 자리에서는 글이 바뀔 때까지 저절로 부탁하지 않는다.
- 저절로 부탁하는 것은 문단의 끝에서만 한다. 문장 가운데에서는 `ask`로만 한다.
- 실패는 한 번 알리고 저절로 다시 하지 않는다.
- 답은 다듬어서 보인다: 이미 쓴 글을 되풀이한 앞부분, 뒤의 글과 겹치는 끝부분, 코드 울타리와 따옴표를 뺀다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter inline-completion dev:page` | 스토리북 열기 (5194) |
| `pnpm --filter inline-completion test` | Node와 Chromium 테스트 |
