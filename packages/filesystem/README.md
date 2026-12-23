# filesystem

DDStudio 로컬/가상 워크스페이스 파일시스템 엔진 (`type: engine`)입니다.

- `filesystem` (`src/index.ts`): DOM·Node 비의존 코어 계약 (`FileSystemProvider`, `FileSystemError`, `normalizeWorkspacePath`, `WatchBatcher`, `WriteQueue`, `createMemoryProvider`)
- `filesystem/node` (`src/node.ts`): Node/Electron 1단계 드라이버 (`createLocalLightProvider` — `chokidar`, `write-file-atomic`, `tinyglobby`, `ignore`, `trash`)

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter filesystem dev:page` | `.sandbox/` 실디스크 연동 Sandbox 콘솔 + 드라이버 Storybook 열기 |
| `pnpm --filter filesystem test` | PathGuard · 실디스크 Atomic/Conflict/Observer 테스트(Node) + Sandbox UI 검사(Chromium) |
| `pnpm --filter filesystem lint` | `eslint-plugin-boundaries` 코어/어댑터 격리 검사 |
| `pnpm --filter filesystem typecheck` | `tsconfig.core.json`(순수 ES2023) · `tsconfig.json` 타입 검사 |
