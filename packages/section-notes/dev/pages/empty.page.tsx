import type { BookPage } from 'dev-book';
import { Demo } from '../demo';

export default {
  group: '써 보기', order: 4, title: '비어 있을 때', badge: 'live', exportPath: 'section-notes/react',
  description: '메모가 하나도 없는 문서입니다.',
  render: () => <Demo start={[]} />,
} satisfies BookPage;
