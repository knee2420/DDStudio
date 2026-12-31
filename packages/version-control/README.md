# version-control

에이전트나 다른 프로그램이 고친 파일을 견주고, 변경마다 수락하거나 거절하고, 저장해 둔 시점으로 되돌립니다. Git은 쓰지 않습니다. 파일을 직접 읽거나 쓰지 않고, 앱이 `WorkspaceHost`로 이어 줍니다.

| 출구 | 내용 |
|---|---|
| `.` | `createVersionControl`: 비교, 결정, 병합, 반영, 복원. `createDocumentVersions`: 문서 하나의 버전. 화면과 Node를 모름 |
| `./react` | `ReviewView`, `ConflictView`, `MergeView`, `CheckpointTimeline`, `changeMarks` |
| `./node` | `createDiskStorage`, `createDocumentStorage`: 체크포인트와 문서의 버전을 폴더에 남기는 저장소 |

```tsx
const vc = createVersionControl(createDiskStorage(folder), { readBlocks }); // 저장소가 없으면 메모리에만 남는다
const before = await vc.checkpoints.create(await readWorkspace(host), { label: '에이전트 시작 전' });
// … 에이전트가 파일을 고친다 …
const session = await vc.checkpoints.review(before.id, await readWorkspace(host));

<ReviewView session={session} views={[documentView]} onApply={apply} />;

async function apply(operations) {
  const prepared = await vc.prepare(host, operations); // 그사이 바뀐 파일은 합치고, 못 합치면 conflicts로 돌려준다
  if (prepared.conflicts.length === 0) await vc.apply(host, prepared.operations);
  // conflicts가 있으면 ConflictView로 묻고, 고른 결과를 함께 apply한다
}
```

`readBlocks`는 문서를 블록으로 나누는 법입니다. 아래 「문서를 나누는 규칙」을 보세요.

이어 주는 예는 [dev/workspace.ts](dev/workspace.ts)(filesystem), [dev/bookKit.tsx](dev/bookKit.tsx)(문서 편집기를 `views`로 끼우기), [dev/ApplyFlow.tsx](dev/ApplyFlow.tsx)(반영과 충돌)에 있습니다.

## 갈라진 폴더 합치기

폴더의 사본에서 따로 고친 것을, 그사이 바뀐 원본에 합칩니다. 한쪽이 폴더를 옮겼으면 다른 쪽이 고치거나 새로 만든 파일이 새 자리로 따라갑니다.

```tsx
const { operations, folders, conflicts } = await vc.prepareMerge(host, branch); // branch: 갈라질 때의 목록과 내용, 사본의 지금 모습
if (conflicts.length === 0) {
  await keepPlan({ operations, folders }); // 고치기 전에 적어 둔다
  await vc.apply(host, operations, folders);
}
// 도중에 꺼졌으면 켤 때 마저 한다. 그사이 사람이 고쳐 못 하면 그 파일은 두고 나머지를 되돌린다
await vc.recover(host, plan.operations, plan.folders);
```

- `host.moveFolder`를 주면 폴더째 옮겨, 숨은 파일과 빈 폴더도 함께 갑니다. 없으면 파일을 하나씩 옮깁니다.
- 양쪽이 서로 다른 곳으로 옮겼거나, 한쪽이 지운 것을 다른 쪽이 고치거나 옮겼으면 충돌입니다.
- 내용이 똑같은 파일이 둘 있고 양쪽이 하나씩 다르게 지우고 옮기면, 어느 것이 어느 것인지 알 길이 없어 짝을 잘못 지을 수 있습니다.

## 큰 폴더에서 바뀐 파일만 읽기

`readWorkspace`는 파일을 모두 읽습니다. 큰 폴더에서는 `host`에 `stamps`(파일마다의 크기와 고친 시각)를 주고 `vc.save(host, …)`로 남기세요. 표시가 지난번과 같은 파일은 읽지 않습니다. `save`, `restore`, `scan`, `trackChanges`가 지문을 함께 쓰고, `createDiskStorage`는 지문을 `index.json`에 적어 두어 다시 켰을 때도 바뀐 파일만 읽습니다.

처음 한 번은 모두 읽고 담아야 합니다. `vc.storeAhead(host)`로 미리 담아 두면 첫 `save`가 오래 걸리지 않습니다. 크기와 고친 시각을 그대로 둔 채 내용만 바꾼 파일은 감시가 알려 줄 때만 알아챕니다.

## 파일 트리에 바뀐 파일 표시하기

`trackChanges`가 작업 폴더를 기준 체크포인트와 계속 견줍니다. 처음 한 번만 모두 읽고, 그 뒤에는 파일 감시가 알려 준 파일만 다시 읽습니다. 내용이 아니라 지문만 기억합니다.

```tsx
const tracker = vc.trackChanges(host);
await tracker.setBaseline(checkpoint.id); // 언제를 기준으로 볼지는 앱이 정한다
await tracker.refresh();
files.watch(null, (events) => void tracker.refresh(events.flatMap((event) => (event.oldPath ? [event.path, event.oldPath] : [event.path]))));

const { changes } = useSyncExternalStore(tracker.subscribe, tracker.getState);
<TreeView provider={tree} marks={changeMarks(changes)} />; // navigator. 색과 글자, 위 폴더의 점
<ActivityBar items={[{ id: 'changes', label: '변경 사항', icon, count: changes.length }]} />; // workspace-layout
```

| 글자 | 뜻 | 색 |
|---|---|---|
| `M` | 고침 | 노랑 |
| `A` | 새로 생김 | 초록 |
| `R` | 이름을 바꾸거나 옮김 | 파랑 |
| `D` | 지움. 트리에는 줄이 없어 위 폴더의 점과 개수로만 보임 | 빨강 |

- 기준을 새 체크포인트로 옮기면 표시가 사라집니다. 에이전트가 체크포인트를 남길 때마다 옮기면 볼 새도 없이 사라지므로, 사용자가 검토를 마쳤을 때 옮기세요.
- `host.list()`가 주는 파일만 셉니다. `node_modules` 같은 폴더를 빼는 것은 앱의 몫입니다.
- 읽기에 실패하면 마지막 모습을 남기고 `error`에 이유를 담습니다. 다음 `refresh` 때 다시 읽습니다.

## 폴더 전체의 시점과 문서 하나의 버전

둘은 서로 모릅니다. 보관하는 폴더도 나누세요. 같은 폴더를 쓰면 한쪽을 정리할 때 다른 쪽의 내용이 지워집니다.

| | 체크포인트 (`vc.checkpoints`) | 문서의 버전 (`createDocumentVersions`) |
|---|---|---|
| 담는 것 | 작업 폴더 전체 | 문서 하나 |
| 쓰는 곳 | 커밋처럼 「여기부터 무엇이 바뀌었나」를 볼 기준 | 이름을 붙여 남기고, 견주고, 그 문서만 되돌리기 |
| 이름을 바꾸면 | 이름 변경으로 알아봄 | `move`로 알려 주면 이력이 따라감 |

- 체크포인트에는 앞의 것(`parentId`)에서 달라진 파일(`changes`)이 함께 적힙니다. 목록은 `summaries()`로 읽으세요. `list()`는 파일 목록까지 모두 읽어 큰 폴더에서는 느립니다.
- 저절로 남는 것은 없습니다. `restore`도 지금 모습을 남기지 않고 되돌리므로, 부르는 쪽이 먼저 물으세요.
- 견주기만 하고 고른 곳을 되돌릴 화면이면 `<ReviewView mode="revert" />`를 쓰세요. 수락·거절이 없고, 누르면 바로 `onApply`로 넘깁니다.

## 짜임새

**형식은 Registry로 고르고, 바뀐 것은 공통 변경 목록(`ReviewChange`)으로 말하고, 파일에는 할 일(`FileOperation`)로 반영합니다.**

파일 → 형식 고르기 → 비교 → 변경 목록 → 수락·거절 → 할 일 → 반영

| 폴더 | 맡은 일 | 형식을 아는가 |
|---|---|---|
| `src/contract` | 서로 주고받는 자료의 모양 (`FormatHandler`, `ReviewChange`, `FileOperation`) | 모름 |
| `src/formats/<형식>` | 형식 하나를 견주고 다시 쓰는 방법. 형식끼리도 서로 모름 | 자기 것만 |
| `src/review` | 형식 고르기, 바뀐 파일 찾기, 수락·거절 | 모름 |
| `src/apply` | 할 일을 파일에 반영, 병합, 충돌 | 모름 |
| `src/checkpoints` | 시점 저장과 복원, 기준 시점에서 달라진 파일 추적, 문서 하나의 버전 | 모름 |
| `src/lib` | 여러 곳에서 쓰는 작은 계산 | JSON 읽기만 |
| `src/adapter` | 비교 라이브러리, 디스크 | 모름 |
| `src/ui` | 화면. 형식별 화면은 `ui/formats` | `ui/formats`만 |

이 방향은 `pnpm lint`가 지킵니다.

### 문서를 나누는 규칙

이 패키지는 Markdown 문법을 모릅니다. 문서(`.md`)를 어떻게 나눌지는 편집기가 정하고, 앱이 `readBlocks`로 넘깁니다. 편집기에 새 블록이 생겨도 여기는 고치지 않습니다.

```ts
readBlocks(text) // → [{ kind, label, start, end, parent, unit, role }]
```

| 칸 | 뜻 |
|---|---|
| `start`, `end`, `parent` | 원문의 자리와 담은 블록 |
| `unit` | `inside`면 안의 블록마다 따로 정하고, `whole`이면 통째로 정합니다 |
| `role` | 다르게 다뤄야 하는 것만: 문단(나눔·합침), 목록 항목(빈 줄을 넣지 않음), `\|` 표(칸마다 보임), 코드, 맨 앞의 속성 |

- `inside`인 블록이 앞뒤에 다 있으면 여는 줄, 안의 블록, 닫는 줄로 나누어 견줍니다. 통째로 새로 생기거나 사라진 블록은 한 번에 정합니다. 반만 받아 문서가 깨지는 일을 막습니다.
- 어느 블록에도 들지 않은 글이 있으면 따로 견주어 잃지 않습니다.
- 넘기지 않으면 문서도 다른 글처럼 줄마다 견줍니다. 이때는 끊어진 링크도 찾지 않습니다.
- 편집기와 잇는 예: [dev/documentBlocks.ts](dev/documentBlocks.ts)

### 형식을 더할 때

앞에 등록된 형식부터 물어보고, 맡지 못하면 다음으로 넘어갑니다. 들어 있는 순서는 그림(통째) → 아웃라인 → JSON → CSV → 문서 → 글입니다.

- **앱에서**: `createVersionControl(storage, { formats: [handler] })`와 `<ReviewView views={[view]} />`. 둘은 `id`로 짝을 짓습니다. 앱의 형식이 먼저 맡습니다. 예: [dev/envFormat.tsx](dev/envFormat.tsx)
- **패키지에서**: `src/formats/<형식>/index.ts`와 `src/ui/formats/`에 하나씩 만들고, `src/index.ts`의 `FORMATS`와 `src/ui/formats/index.tsx`의 `VIEWS`에 한 줄씩 넣습니다. 예: [CSV](src/formats/csv/index.ts)
- 화면(`views`)에는 그 파일을 여는 편집기를 그대로 끼웁니다. 지금 보는 변경, 나란히·통합, 변경 옆의 단추는 `useReview()`로 받습니다. 바뀐 요소에 `data-change`를 붙이면 이전·다음과 눈금이 그 자리를 찾습니다. 문서는 `textPanes`와 `propertyPanes`가 편집기에 띄울 글과 줄 번호로 바꿔 줍니다.
- 화면을 넣지 않은 형식은 원문으로 견주고, 변경마다 줄에 단추가 붙습니다. 그림은 앞뒤를 나란히 보입니다.

| 하려는 일 | 고칠 곳 |
|---|---|
| 새 파일 형식을 알아본다 | `formats`에 추가 |
| 파일에 새로운 일을 한다 (폴더 만들기 등) | `FileOperation`과 `apply`에 추가 |
| 형식을 더하는데 `review`나 `checkpoints`를 고쳐야 한다 | 설계가 새는 신호. `FormatHandler`부터 다시 본다 |

## 알아 둘 것

- 파일은 이미 고쳐진 상태라고 봅니다. 그래서 수락은 그대로 두기, 거절은 되돌리기입니다. 정하지 않은 변경도 그대로 둡니다.
- 얽힌 변경은 함께 정해집니다. 새 항목을 거절하면 그 안의 새 항목도 거절됩니다.
- 새 파일과 지운 파일은 통째로 정합니다.
- 아웃라인은 노드 id로, JSON 배열은 `id`·`key`·`name`으로(없으면 내용으로) 잇습니다. 손으로 줄을 맞춘 JSON은 모양을 지키려고 줄 단위로 견줍니다.
- CSV와 TSV는 행과 열마다 정합니다. 첫 줄을 제목으로 보고, 첫 칸이 같은 행을 먼저 잇습니다. 행의 순서를 바꾸면 삭제와 추가로 보입니다. 칸 수가 어긋난 파일은 줄 단위로 견줍니다.
- 문서 안의 표는 칸마다 보여 주지만 결정은 표 전체로 합니다. 서식 기호가 바뀐 문단은 전과 후를 따로 보여 줍니다.
- `apply`는 도중에 실패하면 앞서 고친 파일을 돌려놓습니다. 돌려놓지 못한 파일은 `notRolledBack`에 담깁니다.
- 아웃라인을 합칠 때는 노드 id로 잇고 칸마다 따로 봅니다. 서로 다른 노드나 다른 칸을 고쳤으면 묻지 않고 합치고, 같은 칸을 다르게 고쳤을 때만 충돌입니다. 한쪽이 지운 것을 다른 쪽이 고쳤으면 남기고 `MergeResult`의 `kept`에 적습니다. 양쪽이 다른 곳으로 옮겼으면 local의 자리를 따릅니다.
- 합친 글이 그 형식으로 읽히는지는 `MergeResult`의 `isValid(text)`로 봅니다.
- `restore`는 지금 모습을 먼저 남긴 뒤 되돌립니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter version-control dev:page` | 스토리북 열기. 체크포인트는 `.sandbox`에 남음 |
| `pnpm --filter version-control test` | Node와 Chromium 테스트 |
| `pnpm --filter version-control typecheck` / `lint` | 타입 / 층 규칙 검사 |

## 라이브러리

`diff`(순서 맞추기, 낱말 비교), `node-diff3`(3방향 병합), `yaml`(문서 속성), `@noble/hashes`(SHA-256), `@pierre/diffs`(원문 비교 화면, Apache-2.0이라 고지 필요).
