# comment

문서에 다는 댓글과 빈칸 메모의 규칙입니다. 화면도 저장도 하지 않습니다. 값을 받아 바뀐 값을 돌려주므로, 앱이 저장하고 화면에 그립니다. 꼭 있는 칸만 정하고, 어디에 달았는지나 붙인 자료 같은 칸은 앱이 더합니다.

```ts
interface Comment extends BaseComment { attached: File[] }
interface Thread extends BaseThread<Comment> { uri: string }

const { openThread, reply } = createComments<Comment, Thread>({ createId, now: Date.now, me: '나', extra: () => ({ attached: [] }) });
let thread = openThread({ uri }, { text: '근거가 있나요? @리서치 매니저' });
thread = reply(thread, { text: '확인했습니다', attached: [file] });
await store.put(thread);
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 묶음을 열고 답 달기 | `openThread`, `reply` |
| 고치기, 지우기, 마무리 | `editComment`, `removeComment`, `setResolved` |
| 표시 누르기 | `toggleReaction` |
| 에이전트가 쓰는 답 | `startAnswer` → `finishAnswer` 또는 `failAnswer` |
| 앱이 더한 칸 고치기 | `changeExtra(thread, id, edit)` |
| `@이름` 찾기와 채우기 | `findMentions`, `completeMention` |
| 본문의 차례로 줄 세우기 | `sortThreads(threads, placeOf)` |

## 규칙

- 앱이 더한 칸은 뜻을 모르고 그대로 들고 다닌다. 꼭 있는 칸을 덮지는 못한다.
- 첫 댓글을 지우면 묶음이 사라진다.
- 마무리한 묶음에 답을 달면 다시 열린다.
- 남이 쓴 것은 고칠 수 없다. 에이전트의 답은 지울 수만 있다.
- 끝나지 않은 답은 `cutAnswers(thread, 까닭)`가 못 쓴 것으로 바꾼다. 앱을 켤 때 부른다.
- 초안을 본문에 넣고 빼는 본보기는 `dev/documentComments.ts`에 있다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter comment dev:page` | 스토리북 열기 (5195) |
| `pnpm --filter comment test` | Node와 Chromium 테스트 |
