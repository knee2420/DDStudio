import type { BookPage } from 'dev-book';
import { CheckTable } from '../components/CheckTable';

export default {
  group: '시험',
  order: 50,
  title: '시나리오 시험',
  badge: '통과·실패',
  exportPath: 'background-tasks',
  description: '우리가 겪을 상황을 그대로 일으키고 기대한 대로 되는지 봅니다. 자동 시험도 같은 목록을 돌립니다.',
  render: (log) => <CheckTable log={log} />,
} satisfies BookPage;
