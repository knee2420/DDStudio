# contracts

프로세스와 패키지 사이를 오가는 데이터의 모양과 실행 중 검사입니다. 다른 패키지는 이 패키지를 가져오지 않고, 앱이 경계에서 씁니다.

- `errors` 오류 모양, `anchor` 문서 안의 자리, `marks` 표시, `agent` 에이전트 진행 상황과 산출물, `ports` 앱이 채우는 자리
- 밖에서 들어온 값은 `parse`로 검사한 뒤 씁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter contracts dev:page` | 스토리북 열기 |
| `pnpm --filter contracts test` | Node와 Chromium 테스트 |
| `pnpm --filter contracts typecheck` / `lint` | 타입 / 층 규칙 검사 |
