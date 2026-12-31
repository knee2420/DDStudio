/**
 * 요금제로 가르는 기능의 이름표. 이름표는 여기에만 적는다.
 * 코드는 요금제가 아니라 이름표를 묻는다. 어느 요금제에서 되는지는 catalog.ts가 정한다
 */
export const FEATURES = {
  'ai.composer': '에이전트에게 맡기기',
  'ai.inline': '고른 글 고치기와 이어 쓸 글 제안',
  'ai.review': 'AI 검토',
  'ai.parallel': '여러 일을 나눠 함께 하기',
  'ai.files': '에이전트에게 파일 정리 맡기기',
  'backend.acp': '내 구독으로 에이전트 쓰기 (ACP)',
  'backend.api': '모든 모델 쓰기 (API)',
  comments: '댓글과 토론',
  notes: '영역 메모와 빈칸 채우기',
  marks: '자료에 마킹',
  library: '자료 서재',
  citations: '인용과 참고문헌',
  reader: '자료 읽기 바와 요약',
  webViewer: '앱 안에서 웹 보기',
  webCrawl: '사이트에서 여러 쪽 모으기',
  webAnalysis: '에이전트에게 웹 페이지 분석 맡기기',
  office: '워드·엑셀·파워포인트 열기',
  convert: '파일을 문서로 바꿔 가져오기',
  scaffold: '아웃라인과 문서 맞추기',
  noteGraph: '그래프 보기',
  export: '내보내기',
  templates: '틀로 문서 만들기',
} as const satisfies Record<string, string>;
export type Feature = keyof typeof FEATURES;

/** 개수로 가르는 것 */
export const LIMITS = { vaults: '작업 폴더' } as const satisfies Record<string, string>;
export type Limit = keyof typeof LIMITS;
