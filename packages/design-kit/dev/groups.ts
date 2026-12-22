export const GROUPS = [
  { id: 'tokens', title: 'Tokens & Overview', description: '베이스 토큰, 테마, 밀도, 설계 원칙' },
  { id: 'inputs', title: '1. 입력 · 폼', description: 'Inputs & Form primitives' },
  { id: 'overlays', title: '2. 오버레이 · 메뉴 · 알림', description: 'Overlays, Menus, Dialogs & Toast' },
  { id: 'layout', title: '3. 레이아웃 · 내비게이션', description: 'Layout, Navigation & Surfaces' },
  { id: 'display', title: '4. 표시 · 피드백', description: 'Display, Status & Feedback' },
  { id: 'composite', title: '5. 복합 · 유틸리티', description: 'Composite & Provider primitives' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];
