import { Button } from '../../../src/core/inputs/button';
import { Toast } from '../../../src/core/overlays/toast';
import type { StoryMeta } from '../../story';

function ToastDemo({ log }: { log: (msg: string) => void }) {
  const manager = Toast.useToastManager();
  return (
    <div style={{ display: 'flex', gap: '8px' }}>
      <Button
        variant="primary"
        onClick={() => {
          manager.add({ title: '저장되었습니다', description: '모든 변경 내용이 반영되었습니다.', type: 'success' });
          log('Toast added: success');
        }}
      >
        성공 알림 띄우기
      </Button>
      <Button
        variant="danger"
        onClick={() => {
          manager.add({ title: '동기화 오류', description: '연결 상태를 확인하세요.', type: 'error' });
          log('Toast added: error');
        }}
      >
        오류 알림 띄우기
      </Button>
    </div>
  );
}

const story: StoryMeta = {
  group: 'overlays',
  order: 9,
  title: 'Toast',
  tier: 'Tier 1',
  basePart: '@base-ui/react/toast',
  exportPath: "import { Toast } from 'design-kit/core/overlays/toast';",
  description: '저장 완료, 복사됨, 백그라운드 작업·오류 알림.',
  render: (log) => <ToastDemo log={log} />,
};

export default story;
