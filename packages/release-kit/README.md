# release-kit

설치 파일을 만들고 업데이트하는 데 쓰는 도구 모음입니다. 출구마다 따로 쓸 수 있습니다.

| 출구 | 하는 일 |
|---|---|
| `./build` | `createBuilderConfig`: electron-builder 설정. 네이티브 모듈은 asar 밖에 둔다 |
| `./update` | `createUpdateController`: 확인 → 받기 → 설치 상태. 화면에서도 쓴다 |
| `./update/electron` | `createElectronUpdatePort`: electron-updater 연결 (main에서만) |

빌드는 `electron-builder --publish never`로 부릅니다. 올리는 일은 사람이 승인합니다. 서명 정보는 환경 변수로 받습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter release-kit dev:page` | 스토리북 열기 |
| `pnpm --filter release-kit test` | Node와 Chromium 테스트 |
| `pnpm --filter release-kit typecheck` / `lint` | 타입 / 층 규칙 검사 |
| `pnpm --filter release-kit test:pack` | 작은 앱을 실제로 패키징해 실행. SQLite와 업데이트 받기를 본다 (Windows) |

설치 파일(NSIS) 만들기, 코드 서명, 업데이트 설치 자체는 아직 확인하지 않았습니다.
