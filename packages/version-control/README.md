# version-control

에이전트나 다른 프로그램이 고친 파일을 견주고, 변경마다 수락하거나 거절하고, 저장해 둔 시점으로 되돌립니다. Git은 쓰지 않습니다. 파일을 직접 읽거나 쓰지 않고, 앱이 `WorkspaceHost`로 이어 줍니다.

| 출구 | 내용 |
|---|---|
| `.` | `createVersionControl`: 비교, 결정, 병합, 반영, 복원. 화면과 Node를 모름 |
| `./react` | `ReviewView`, `ConflictView`, `MergeView`, `CheckpointTimeline` |
| `./node` | `createDiskStorage`: 체크포인트를 폴더에 남기는 저장소 |

```tsx
const vc = createVersionControl(createDiskStorage(folder)); // 인자가 없으면 메모리에만 남는다
const before = await vc.checkpoints.create(await readWorkspace(host), { label: '에이전트 시작 전' });
// … 에이전트가 파일을 고친다 …
const session = await vc.checkpoints.review(before.id, await readWorkspace(host));

<ReviewView session={session} renderMarkdown={(markdown) => <EditorView markdown={markdown} editable={false} />} onApply={apply} />;

async function apply(operations) {
  const prepared = await vc.prepare(host, operations); // 그사이 바뀐 파일은 합치고, 못 합치면 conflicts로 돌려준다
  if (prepared.conflicts.length === 0) await vc.apply(host, prepared.operations);
  // conflicts가 있으면 ConflictView로 묻고, 고른 결과를 함께 apply한다
}
```

이어 주는 예는 [dev/workspace.ts](dev/workspace.ts)(filesystem), [dev/bookKit.tsx](dev/bookKit.tsx)(편집기), [dev/ApplyFlow.tsx](dev/ApplyFlow.tsx)(반영과 충돌)에 있습니다.

## 알아 둘 것

- 파일은 이미 고쳐진 상태라고 봅니다. 그래서 수락은 그대로 두기, 거절은 되돌리기입니다. 정하지 않은 변경도 그대로 둡니다.
- 얽힌 변경은 함께 정해집니다. 새 항목을 거절하면 그 안의 새 항목도 거절됩니다.
- 새 파일과 지운 파일은 통째로 정합니다.
- 아웃라인은 노드 id로, JSON 배열은 `id`·`key`·`name`으로(없으면 내용으로) 잇습니다. 손으로 줄을 맞춘 JSON은 모양을 지키려고 줄 단위로 견줍니다.
- 표는 칸마다 보여 주지만 결정은 표 전체로 합니다. 서식 기호가 바뀐 문단은 전과 후를 따로 보여 줍니다.
- `apply`는 도중에 실패하면 앞서 고친 파일을 돌려놓습니다. 돌려놓지 못한 파일은 `notRolledBack`에 담깁니다.
- `restore`는 지금 모습을 먼저 남긴 뒤 되돌립니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter version-control dev:page` | 스토리북 열기. 체크포인트는 `.sandbox`에 남음 |
| `pnpm --filter version-control test` | Node와 Chromium 테스트 |
| `pnpm --filter version-control typecheck` / `lint` | 타입 / 층 규칙 검사 |

## 라이브러리

`diff`(순서 맞추기, 낱말 비교), `node-diff3`(3방향 병합), `yaml`(문서 속성), `@noble/hashes`(SHA-256), `@pierre/diffs`(원문 비교 화면, Apache-2.0이라 고지 필요).
