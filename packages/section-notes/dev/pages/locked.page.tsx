import type { BookPage } from 'dev-book';
import { Demo } from '../demo';

export default {
  group: '써 보기', order: 3, title: '읽기만', badge: 'live', exportPath: 'section-notes/react',
  description: '요금제가 내려가면 적어 둔 것을 볼 수만 있습니다.',
  render: () => <Demo canEdit={false} />,
} satisfies BookPage;
