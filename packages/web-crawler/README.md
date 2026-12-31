# web-crawler

웹 페이지를 허락받고 안전하게 수집하는 **3단계 하이브리드 웹 크롤러 엔진 (`type: engine`)** 입니다.
고속 HTTP 수집 → 내장 Electron 렌더링(중첩 iframe 포함) → **동승 브라우저(Chrome MV3 확장 / Electron CDP)** 까지 하나의 인터페이스로 연결합니다.

- `.`: `createWebCrawler`, `crawl`, `extractPage` (Defuddle + Readability + 구조화 추출), `buildPageSnapshot` (`[eN]` 접근성 스냅샷 + 민감 마스킹), `createCompanionGuard`, `createBrowserTools`, `memoryGrants` — Node/Electron 비의존 순수 레이어
- `./node`: `createNodeRequester`, `createCompanionBridge` (로컬 루프백 WebSocket + 6자리 페어링 코드 + 확장 Origin CSRF 차단), `buildNativeMessagingManifest`
- `./electron`: `createElectronWeb` (중첩 iframe 수집 포함), `createElectronCompanion` (내장 Chromium + CDP `Network.enable` + 스크린샷)
- `./electron`의 `createElectronViewer`: 사람에게 보이지 않는 창으로 페이지를 연 채 화면마다 찍고, 폭을 바꾸고, 구조·스타일·HTML을 읽는다. 로그인 없는 전용 저장소를 쓰고, 마우스와 앞에 있는 창을 건드리지 않으며, 알림·인쇄·권한 창과 다운로드를 막는다. 안쪽 주소는 `inside: true`로 연 그 서버만 된다. 막은 사이트는 `CrawlError`로 알린다. `peek`은 하는 일을 멈추지 않고 지금 모습과 손대는 곳을 옆에서 보여 준다
  - `act`: 누르고, 적고, 옮겨 간다. 무엇을 누르는지 코드가 보고 `free`(메뉴, 탭, 링크) · `type`(글 적기) · `ask`(보내기, 저장, 삭제, 알 수 없는 것)로 나눠 `approve`를 부른다. 결제, 로그인, 비밀번호, 인증번호, 로봇 확인, 파일 올리기는 `never`라 부르는 쪽이 허락해도 하지 않는다
  - `handOver` / `takeBack`: 사람만 할 수 있는 것이 나오면 같은 창을 사람에게 보이고, 끝나면 숨기고 이어서 본다. 그동안 다른 일은 거절한다
  - `signedIn: true`: `electronWeb.signedIn`의 저장소로 연다. 은행, 결제, 비밀번호 관리 사이트는 열지 않는다. 허락은 부르는 쪽이 먼저 받는다
  - `pdf` / `files`: 지금 모습을 PDF로, 또는 스크립트를 뺀 HTML 묶음으로 준다. 파일로 쓰는 일은 부르는 쪽이 한다
- `./extension`: Chrome / Edge / Whale에서 바로 로드할 수 있는 MV3 동승 확장 프로그램 (`manifest.json`, `background.js`, `popup.*`)
- `./testkit`: 시험용 로컬 웹 서버(포털·중첩 iframe 블로그·인터랙티브 대시보드·봇 차단 포함)와 Electron 실행기

## 쓰는 법

```ts
import { buildPageSnapshot, crawl, createCompanionGuard, createWebCrawler, extractPage, readCrawlRequest } from 'web-crawler';
import { createElectronCompanion, createElectronWeb } from 'web-crawler/electron';

const web = createElectronWeb({ electron, partition });
const companion = createCompanionGuard(
  createElectronCompanion({ electron, partition, extract: extractPage, snapshot: buildPageSnapshot }),
  { approveAction: async ({ reason }) => confirmUser(reason) },
);

const crawler = createWebCrawler({
  agentName: 'MyApp',
  request: web.request,
  browser: web.browser,
  companion,
  grants,
});

// mode: 'auto' → HTTP/렌더링 실패(봇 차단·robots 등) 시 사용자 승인 후 동승 브라우저로 전환
const report = await crawl(crawler, readCrawlRequest({ urls, scope: 'page', mode: 'auto', extractMode: 'auto' }), {
  run,
  signal,
  readMany,
  ask,
  report,
});
```

## 보안 및 안전 규칙

- **허락 전 요청 0건**: `grants` 허락 전에는 `robots.txt`조차 읽지 않으며, 다른 사이트로 리다이렉트되면 다시 묻습니다.
- **SSRF / 사내망 차단**: `127.0.0.1`, 사설 IP, 메타데이터 IP(`169.254.169.254`)는 리다이렉트·스크립트 경로를 포함해 모두 차단합니다.
- **동승 브라우저 보안 가드 (`createCompanionGuard`)**:
  - 금융·결제·비밀번호 관리자 도메인(`DEFAULT_BLOCKED_SITES`) 원천 차단(`action_denied`)
  - 쓰기 동작(`click`, `type`, `press`, `evaluate`) 실행 전 `approveAction` 사용자 승인 게이트 강제
  - 접근성 스냅샷에서 비밀번호·카드·토큰 입력 칸 자동 `[REDACTED]` 마스킹 및 민감 칸 `type` 차단
  - 네트워크 로그 쿼리스트링의 `token`/`api_key`/`password`/`secret` 등 자동 마스킹
  - 로컬 브리지(`createCompanionBridge`)는 `127.0.0.1` 전용 + `chrome-extension://` Origin 강제 검사 + 6자리 1회성 페어링 코드(`timingSafeEqual`) + Kill Switch
- **Chrome MV3 확장(`extension/`)**: `chrome.scripting` + `allFrames: true`로 읽기 시 노란 디버거 배너 없이 중첩 iframe까지 수집하며, 전용 탭 그룹으로 에이전트 탭을 격리합니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter web-crawler dev:page` | 스토리북 (http://localhost:5205). 크롤 콘솔 + 동승 브라우저 콘솔 + 시나리오 시험 |
| `pnpm --filter web-crawler test:node` | 핵심 규칙, 구조화·스냅샷·보안 가드, WebSocket 브리지, 진짜 Electron CDP 동승 시험 |
| `pnpm --filter web-crawler test:browser` | 스토리북 화면에서 크롤 콘솔 + 동승 브라우저 E2E 시험 (Chromium) |
