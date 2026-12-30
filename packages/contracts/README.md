# contracts

프로세스와 패키지 사이를 오가는 데이터의 모양과 실행 중 검사입니다. 다른 패키지의 코어(`src`)는 이 패키지를 가져오지 않고, 앱이 경계에서 씁니다. 패키지의 `dev`와 `test`에서는 써도 됩니다. `pnpm lint:repo`가 검사합니다.

- `src/schema`: 가리키기(`places`), 번호(`ids`), 시킨 일(`task`), 화면에 보이기(`activity`), 읽고 고치기(`document`), 자료와 근거(`source`), 평가(`evaluation`), 폴더와 대화(`workspace`), 등록표(`registry`), 실패(`errors`)
- 스펙 문서의 dto와 이름이 같습니다. 어느 길(contract)로 오가는지는 앱의 기능 폴더(`common/`)가 정합니다.
- 밖에서 들어온 값은 `parse`로 검사한 뒤 씁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter contracts dev:page` | 스토리북 열기 |
| `pnpm --filter contracts test` | Node와 Chromium 테스트 |
| `pnpm --filter contracts typecheck` / `lint` | 타입 / 층 규칙 검사 |
