import type { BookPage } from 'dev-book';
import { Demo } from '../demo';

export default {
  group: '써 보기', order: 1, title: '영역 메모 목록', badge: 'live', exportPath: 'section-notes/react',
  description: '카드를 펴서 자료를 체크하고, 지침을 적고, 생성합니다. 완료하면 히스토리로 갑니다.',
  render: () => <Demo />,
} satisfies BookPage;
