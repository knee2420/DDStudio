# comment

문서에 다는 댓글과 빈칸 메모의 규칙입니다. 화면도 저장도 하지 않습니다. 값을 받아 바뀐 값을 돌려주므로, 앱이 DB에 적고 화면에 그립니다. 모양은 `contracts`의 `CommentThread`입니다.

```ts
const { openThread, reply, setResolved } = createComments({ createId, now: Date.now, me: '나' });
let thread = openThread({ uri, anchor, quote: '고른 글', text: '근거가 있나요? @리서치 매니저' });
thread = reply(thread, { text: '확인했습니다' });
await store.put(thread);
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 묶음을 열고 답 달기 | `openThread`, `reply` |
| 고치기, 지우기, 마무리 | `editComment`, `removeComment`, `setResolved` |
| 표시 누르기 | `toggleReaction` |
| 에이전트가 쓰는 답 | `startAnswer` → `finishAnswer` 또는 `failAnswer` |
| 초안을 본문에 넣고 빼기 | `adoptDraft(thread, id, replaced)`, `withdrawDraft` |
| 메모와 재료 고치기 | `updateMemo` |
| `@이름` 찾기와 채우기 | `findMentions`, `completeMention` |
| 본문의 차례로 줄 세우기 | `sortThreads(threads, placeOf)` |

## 규칙

- 한 묶음에서 본문에 들어간 초안은 하나뿐이다. 다른 것을 넣으면 앞의 것은 빠진다.
- 첫 댓글을 지우면 묶음이 사라진다. 메모는 댓글이 없어도 남는다.
- 마무리한 묶음에 답을 달면 다시 열린다.
- 남이 쓴 것은 고칠 수 없다. 에이전트의 답은 지울 수만 있다.
- 앱이 꺼져 끝나지 않은 답은 `cutAnswers`가 「끊김」으로 바꾼다.
- 자리는 `contracts`의 `Anchor` 그대로다. 글이 바뀌었을 때 다시 찾는 일은 앱이 한다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter comment dev:page` | 스토리북 열기 (5195) |
| `pnpm --filter comment test` | Node와 Chromium 테스트 |
