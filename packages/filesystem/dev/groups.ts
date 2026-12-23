export const GROUPS = [
  { id: 'sandbox', title: 'Sandbox 콘솔', description: '실시간 파일 R/W · 충돌 · Observer 테스트' },
  { id: 'core', title: '코어 계약 & 드라이버', description: '에러 코드, 드라이버 일치성, PathGuard, Atomic 저장' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];
