export const GROUPS = [
  { id: 'demo', title: '라이브 데모', description: 'Dockview 기반 풀 워크스페이스 체험' },
  { id: 'common', title: 'CORE (src/common)', description: 'DOM 없는 순수 모델 · 레지스트리 · 직렬화 · 명령' },
  { id: 'browser', title: '컴포넌트 (src/browser)', description: 'Dockview + design-kit UI 어댑터 조각' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];
