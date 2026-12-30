import type { BookPage } from 'dev-book';
import type { ReactNode } from 'react';
import '../dev.css';

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="db-spec-table wc-table">
      <thead><tr>{head.map((text) => <th key={text}>{text}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}

const Overview = () => (
  <>
    <section className="wc-section">
      <h3>3단계 하이브리드 수집 파이프라인</h3>
      <Table
        head={['단계', '경로', '하는 일', '지키는 것']}
        rows={[
          ['1단계 (고속)', 'HTTP 요청 (Electron net / Node)', 'robots.txt·사이트맵 확인 후 Defuddle + 구조화 추출기로 빠르게 읽는다', '허락 전 요청 0건, 사내망·로컬호스트 차단'],
          ['2단계 (렌더링)', '내장 브라우저 (Electron BrowserWindow)', 'SPA·CSR 빈 페이지나 중첩 iframe(mainFrame 등)이 있으면 화면을 그려 수집한다', '세션 격리, 하위 프레임 HTML 병합'],
          ['3단계 (동승)', '동승 브라우저 (Chrome MV3 확장 / Electron CDP)', '봇 차단(403)·로그인 벽·포털 검색·폼 상호작용 시 사용자 브라우저에 동승해 읽고 조작한다', '6자리 페어링 코드, 민감 사이트 차단, 쓰기 승인 게이트, 민감 필드 마스킹'],
        ]}
      />
      <p>
        <a href="#/console">크롤 콘솔</a>에서 다중 페이지 수집과 에스컬레이션을, <a href="#/companion">동승 브라우저</a>에서 실제 탭 제어·스냅샷·캡처·네트워크 로그를 바로 체험할 수 있습니다.
      </p>
    </section>
    <section className="wc-section">
      <h3>콘텐츠 추출 및 LLM 스냅샷 모드</h3>
      <Table
        head={['모드 (extractMode)', '주력 엔진', '대상 페이지', '출력물']}
        rows={[
          ['auto / article', 'Defuddle (+ Readability 폴백)', '기사, 문서, 중첩 iframe 블로그', '정제 Markdown + 안전한 HTML + 메타(저자·날짜·설명)'],
          ['structured', '구조화 추출기 (extractStructured)', '포털 검색 결과, 쇼핑·상품 목록, 비교 표', '결과 카드 목록 + 정규화 테이블 + 페이지네이션 링크 + 합성 Markdown'],
          ['snapshot', '접근성 스냅샷 (buildPageSnapshot)', '에이전트 클릭·입력 상호작용 페이지', '[e1]~[eN] ref 개요 + CSS 선택자 매핑 + 비밀번호·토큰 [REDACTED]'],
        ]}
      />
    </section>
    <section className="wc-section">
      <h3>상용 환경 보안 가드 (createCompanionGuard + CompanionBridge)</h3>
      <Table
        head={['위협 / 제약', '구현된 방어선']}
        rows={[
          ['로컬 브리지 CSRF (웹사이트가 ws://127.0.0.1 접속)', '확장 Origin(chrome-extension://) 강제 검사 + 6자리 1회성 페어링 코드(timingSafeEqual)'],
          ['금융·결제·비밀번호 관리자 오조작', 'DEFAULT_BLOCKED_SITES 하드 차단(action_denied) + allowedSites 화이트리스트'],
          ['에이전트의 무단 버튼 클릭·폼 제출', 'click·type·press·evaluate 쓰기 동작마다 approveAction 사용자 승인 게이트'],
          ['비밀번호·카드·토큰 유출', '접근성 스냅샷에서 민감 input 자동 [REDACTED] + 네트워크 로그 쿼리 토큰 마스킹'],
          ['비정상 폭주·긴급 중단', '동시 탭 수 상한(maxConcurrentTabs) + 인간형 최소 간격(minGapMs) + 즉시 Kill Switch'],
        ]}
      />
    </section>
  </>
);

export default {
  group: '소개',
  order: 0,
  title: '개요',
  badge: '3단계 하이브리드',
  exportPath: 'web-crawler',
  description: 'HTTP 고속 수집 → 내장 Electron 렌더링(중첩 iframe 포함) → 동승 브라우저(Chrome MV3 확장 / Electron CDP) 3단계 하이브리드 웹 크롤러 엔진입니다.',
  render: () => <Overview />,
} satisfies BookPage;
