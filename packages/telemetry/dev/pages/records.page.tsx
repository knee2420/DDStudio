import type { BookPage } from 'dev-book';
import { RecordsViewer } from '../records/RecordsViewer';

export default {
  group: '써 보기',
  order: 4,
  title: '앱이 남긴 기록',
  badge: '기록',
  exportPath: 'telemetry/react',
  description: '앱이 보관 폴더의 telemetry에 남긴 파일을 봅니다. 폴더를 통째로 넣으면 파트별로 흩어진 기록이 이음표로 다시 이어집니다. 파일은 이 화면에서만 읽고 어디에도 보내지 않습니다.',
  render: () => <RecordsViewer />,
} satisfies BookPage;
