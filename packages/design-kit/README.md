# design-kit

DDStudio 화면 패키지들이 함께 쓰는 디자인 조각 모음 (`type: kit`).

- **Facade 없음**: 필요한 구역과 조각만 출구 경로로 꺼내 씁니다.
- **구역 분리**: `tokens`(base / document), `presets`(default / editorial / compact), `core`(inputs / overlays / layout), `prose`(문서 인자 스타일).
- **멀티 프리셋**: 같은 컴포넌트·`.dd-prose` 위에 `[data-kit='default' | 'editorial' | 'compact']` × `[data-theme='light' | 'dark']`를 갈아끼울 수 있습니다.
- **토큰 단일 원천**: 색과 글꼴은 `src/tokens/*`와 `src/presets/*`에만 적고, 모든 `core` 조각과 `prose`는 `--dd-*` 변수만 참조합니다.

## 출구

- `design-kit/tokens/base.css` · `design-kit/tokens/document.css`
- `design-kit/presets/default.css` · `design-kit/presets/editorial.css` · `design-kit/presets/compact.css`
- `design-kit/prose.css`
- `design-kit/core/inputs/{button,select,input,checkbox}`
- `design-kit/core/overlays/{menu,popover,tooltip}`
- `design-kit/core/layout/{card,tabs,toolbar,badge}`

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter design-kit dev:page` | Design Book (프리셋·테마 전환 + 개별 인자 Specimen + 실시간 적용 스타일 스펙 표) |
| `pnpm --filter design-kit test` | 토큰·출구 규약 검사(Node), 컴포넌트·프리셋 전환 검사(Chromium) |
| `pnpm --filter design-kit lint` | 구역·조각 경계 검사 |
| `pnpm --filter design-kit typecheck` | 타입 검사 |
