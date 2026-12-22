import { Button } from '../../../src/core/inputs/button';
import { AlertDialog } from '../../../src/core/overlays/alert-dialog';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 7,
  title: 'AlertDialog',
  tier: 'Tier 1',
  basePart: '@base-ui/react/alert-dialog',
  exportPath: "import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';",
  description: '삭제/덮어쓰기 확인 대화상자.',
  render: (log) => (
    <AlertDialog.Root onOpenChange={(o) => log(`AlertDialog: ${o}`)}>
      <AlertDialog.Trigger render={<Button variant="danger">항목 삭제</Button>} />
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>정말 삭제하시겠습니까?</AlertDialog.Title>
            <AlertDialog.Description>이 작업은 되돌릴 수 없습니다.</AlertDialog.Description>
            <AlertDialog.Footer>
              <AlertDialog.Close render={<Button variant="outline">취소</Button>} />
              <AlertDialog.Close render={<Button variant="danger" onClick={() => log('AlertDialog: 삭제 확정')}>삭제</Button>} />
            </AlertDialog.Footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  ),
};

export default story;
