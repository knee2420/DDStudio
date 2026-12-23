# version-control

무거운 외부 Git 바이너리 없이 동작하는 DDStudio용 비-Git 경량 체크포인트 · 다층 Diff · 3-Way 병합 엔진(`type: engine`)입니다.

## 설계 원칙

- **층 분리**: `src/index.ts` (Facade 단일 입구) → `src/core/` (외부 라이브러리 직접 호출 금지) → `src/adapter/` (`diff`, `node-diff3`, `microdiff` 격리)
- **브라우저 · Node 겸용**: `node:*` 의존성 없이 순수 JS로 동작하여 Electron 렌더러/메인·Agent·브라우저 Storybook에서 동일하게 실행됩니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter version-control dev:page` | 다층 Diff & 체크포인트 Storybook 콘솔 열기 |
| `pnpm --filter version-control test` | 경계 격리·엔진 단위 테스트(Node) + Storybook 콘솔 테스트(Chromium) |
| `pnpm --filter version-control typecheck` | 코어(`tsconfig.core.json`) · 전체(`tsconfig.json`) 타입 검사 |
| `pnpm --filter version-control lint` | `eslint-plugin-boundaries` 층 규칙 검사 |

## 설치된 의존성

- `diff@9.0.0` (`BSD-3-Clause`): 줄/단어 인라인 Diff 및 Unified 패치
- `node-diff3@4.0.0` (`MIT`): 3-Way 자동 병합 및 충돌 청크 검출
- `@pierre/diffs@1.7.3` (`Apache-2.0`): 글 비교 화면. 출구 `version-control/react`의 `TextDiffView`에서만 쓴다
- `microdiff@1.6.0` (`MIT`): JSON Path 트리 Diff
- `devDependencies`: `design-kit` (`workspace:*`, `dev/` 콘솔 전용), `lucide-react`, `vitest`, `@vitest/browser-playwright`, `eslint-plugin-boundaries`
