# local-store

SQLite 저장소 엔진 (`type: engine`)입니다. 대화, 작업 대기열, 화면 상태, 글 조각의 표는 패키지가 알고, 그 밖의 표와 마이그레이션의 차례는 앱이 정합니다.

- `local-store` (`src/index.ts`): 타입·계약·에러. Node 없이 쓸 수 있어 renderer에서도 가져올 수 있다
- `local-store/node` (`src/node.ts`): `openLocalStore` — better-sqlite3 + Kysely 드라이버. Electron main에서만 연다

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter local-store dev:page` | `.sandbox/sandbox.db`를 쓰는 Sandbox 콘솔 열기 (http://localhost:5176) |
| `pnpm --filter local-store test:node` | 마이그레이션·저장·백업·경계 규칙 (실제 SQLite, 임시 폴더) |
| `pnpm --filter local-store test:browser` | Sandbox 화면 → 실제 SQLite 흐름 (Chromium) |
| `pnpm --filter local-store test` | 위의 두 가지 |
| `pnpm --filter local-store test:electron` | 실제 Electron에서 DB 열기·쓰기·백업. better-sqlite3나 Electron 버전을 바꿨을 때와 배포 전에 |

## 작업 대기열

```ts
await store.tasks.recover('all'); // 앱을 시작할 때 한 번, 작업을 돌리기 전에
const task = await store.tasks.claimNext({ leaseMs: 60_000 });
if (task) {
  try {
    await run(task); // 오래 걸리면 도중에 extendLease(task, …)
    await store.tasks.complete(task);
  } catch (error) {
    await store.tasks.fail(task, String(error)); // 횟수가 남았으면 1초, 2초, 4초 … 뒤에 다시 대기
  }
}
```

- 최소 한 번 실행된다. 실행 도중 앱이 꺼지면 같은 작업이 다시 올 수 있으므로 처리기는 두 번 받아도 괜찮아야 한다.
- 선점을 잃은 처리기의 `complete`·`fail`·`extendLease`는 아무것도 바꾸지 않는다(`false`/`null`).
- 같은 `idempotencyKey`는 작업이 끝난 뒤에도 다시 들어가지 않는다. 반복 작업은 키에 날짜 등을 넣는다.
- 실행 중에는 `recover('expired')`를 주기적으로 불러 멈춘 작업을 거둔다.

## 기록 표

번호 하나에 내용 하나를 담는 표(댓글, 설정 …)는 모두 `store.records.<표>`로 다룹니다. 어떤 표가 있는지는 열 때 `records`로 넘기고(표 이름 → 찾을 때 쓰는 칸), 내용의 모양은 앱이 검사합니다. 자료의 글 조각은 `store.pieces`가 찾기 색인과 함께 맡습니다.

작업 폴더의 글을 찾는 색인은 이 DB에 두지 않습니다. `openIndexStore(path)`가 **작업 폴더마다 파일 하나**를 열고, `search-index` 패키지가 여기에 담습니다. 지워도 파일에서 다시 만드는 것이라, 깨졌거나 표의 모양이 다르면 묻지 않고 새로 만듭니다.

## 열기와 마이그레이션

```ts
const store = await openLocalStore({
  dbPath, backupDir,
  records: { comments: ['uri'] },
  migrations: {
    v001_initial: baseTables,
    v002_records: joinMigrations(recordTables({ comments: ['uri'] }), pieceTables),
  },
});
await store.records.comments.list({ keys: { uri: '글.md' } });
```

- 표를 더할 때는 다음 번호의 마이그레이션을 더하고 `records`에도 적는다. **한 번 내보낸 이름과 내용은 고치지 않는다.** 이름이 바뀌면 전에 만든 DB를 열지 못한다.
- `baseTables`, `pieceTables`, `recordTables`가 만드는 모양도 고치지 않는다. 바꿀 것이 있으면 새 조각을 더한다.
- 조각으로 안 되는 것은 `sql`로 직접 적는다. 본보기는 `dev/schema.ts`에 있다.

밀린 마이그레이션은 백업 후 한 트랜잭션으로 실행된다. 실패하거나 외래 키가 깨지면 전부 되돌린다.
