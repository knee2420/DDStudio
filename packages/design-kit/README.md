# design-kit

DDStudio 앱 전반 공용 UI 프리미티브와 베이스 토큰 패키지입니다. 문서 본문 `prose`와 에디터 전용 블록 CSS·컴포넌트는 각 에디터 패키지(`editor-markdown` 등)가 소유하며, 이 패키지는 범용 UI 조각만 제공합니다.

## 설계 원칙

- **바탕 부품**: `@base-ui/react` (`1.10.0`), 아이콘(`lucide-react`)
- **스타일 레이어**: `shadcn` 패턴(`cva` + `clsx` + `tailwind-merge`) + `--dd-*` 베이스 토큰 (`Light` / `Dark` / `Compact`)
- **조각 독립성**: 루트 `"."` Facade 없이 조각별 subpath export만 제공합니다 (`./core/<zone>/<piece>`, `./tokens/base.css`). 조각 간 교차 import를 금지합니다.
- **상태 비보유(Stateless UI)**: 앱 상태나 비즈니스 로직을 가지지 않습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter design-kit dev:page` | Storybook 스타일 Design Book 열기 |
| `pnpm --filter design-kit test` | 폴더·토큰·출구 검사(Node) + 상호작용·Storybook 검사(Chromium) |
| `pnpm --filter design-kit lint` | `eslint-plugin-boundaries` 구역·조각 경계 검사 |
| `pnpm --filter design-kit typecheck` | TypeScript 엄격 타입 검사 |

## 폴더 구조

```
src/
├ tokens/          Light/Dark/Compact 베이스 토큰 (tokens.css, base.css, index.ts)
├ shared/          공용 클래스 병합 유틸 (cn.ts)
└ core/
   ├ inputs/       button, pressable, toggle, input, textarea, select, combobox, checkbox, switch, radio-group, number-field, slider, field, password-field, otp-field
   ├ overlays/     menu, context-menu, popover, tooltip, preview-card, dialog, alert-dialog, drawer, toast, menubar, navigation-menu
   ├ layout/       toolbar, tabs, accordion, collapsible, scroll-area, separator, resize-handle, card
   ├ display/      badge, chip, kbd, avatar, progress, meter, skeleton, spinner
   └ composite/    listbox, providers  (트리·팔레트는 navigator 패키지)
dev/               Storybook 스타일 Design Book (`dev/stories/**/*.story.tsx`)
test/              규약·토큰·출구·Chromium 브라우저 테스트
```
