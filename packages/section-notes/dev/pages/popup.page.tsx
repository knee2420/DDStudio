import type { BookPage } from 'dev-book';
import { Demo } from '../demo';

export default {
  group: '써 보기', order: 2, title: '글 위에 뜨는 창', badge: 'live', exportPath: 'section-notes/react',
  description: '본문의 번호를 누르면 뜨는 창의 안쪽입니다. 띄우는 자리는 앱이 정합니다.',
  render: () => <Demo isPopup />,
} satisfies BookPage;
