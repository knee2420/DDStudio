# workspace-layout

Dockview(`dockview-react`) + `design-kit` + `tinykeys` 기반의 DDStudio 작업 공간 레이아웃 패키지입니다.

- `workspace-layout` (`src/index.ts`): DOM 없는 CORE 모델 (`createPanelRegistry`, `ClosedTabsHistory`, `safeParseWorkspaceSnapshot`, `serializeWorkspaceSnapshot`, `LAYOUT_PRESETS`, `WORKSPACE_COMMANDS`)
- `workspace-layout/react` (`src/react.ts`): React UI 셸 (`WorkspaceShell`, `ActivityBar`, `SidebarPane`, `createCustomTab`, `createGroupHeaderActions`, `createWorkspaceWatermark`, `workspaceTheme`)

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter workspace-layout dev:page` | 라이브 Dockview 데모 + 컴포넌트별 설명 페이지 열기 |
| `pnpm --filter workspace-layout test` | CORE/토큰/폴더 검사(Node) + Dockview/Storybook 검사(Chromium) |
| `pnpm --filter workspace-layout lint` | `eslint-plugin-boundaries` 층 분리 검사 |
| `pnpm --filter workspace-layout typecheck` | common(DOM 제외) · browser 별도 타입 검사 |
