import type { Identity } from '../src/index';

/** 시험용으로 지어낸 사람들 */
export const PEOPLE = {
  개인: { userId: 'user-1', name: '한가람', email: 'garam@example.test', team: null, role: null },
  '팀 관리자': { userId: 'user-2', name: '이누리', email: 'nuri@example.test', team: { id: 'team-1', name: '바다팀' }, role: 'admin' },
  팀원: { userId: 'user-3', name: '박새롬', email: 'saerom@example.test', team: { id: 'team-1', name: '바다팀' }, role: 'member' },
} satisfies Record<string, Identity>;
export type PersonName = keyof typeof PEOPLE;
