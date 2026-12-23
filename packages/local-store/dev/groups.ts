export const GROUPS = [
  { id: 'sandbox', title: 'Sandbox 콘솔' },
  { id: 'scenario', title: '시나리오' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];
