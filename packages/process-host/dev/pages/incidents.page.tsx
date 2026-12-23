import type { BookPage } from 'dev-book';
import { CheckTable } from '../components/CheckTable';

export default {
  group: '시험',
  order: 50,
  title: '사고 대응 시험',
  badge: '통과·실패',
  exportPath: 'process-host/node',
  description: '미리 준비한 사고를 실제 프로세스에 일으키고, 기대한 대로 대응하는지 판정합니다. 자동 테스트도 같은 목록을 돌립니다.',
  render: (log) => <CheckTable log={log} />,
} satisfies BookPage;
