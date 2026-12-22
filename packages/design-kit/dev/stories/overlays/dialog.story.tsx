import { Button } from '../../../src/core/inputs/button';
import { Input } from '../../../src/core/inputs/input';
import { Dialog } from '../../../src/core/overlays/dialog';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 6,
  title: 'Dialog',
  tier: 'Tier 1',
  basePart: '@base-ui/react/dialog',
  exportPath: "import { Dialog } from 'design-kit/core/overlays/dialog';",
  description: '설정 모달, 생성 대화상자.',
  render: (log) => (
    <Dialog.Root onOpenChange={(o) => log(`Dialog: ${o}`)}>
      <Dialog.Trigger render={<Button variant="primary">새 프로젝트 만들기</Button>} />
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup>
            <Dialog.Title>새 프로젝트 생성</Dialog.Title>
            <Dialog.Description>프로젝트 이름과 저장 위치를 지정하세요.</Dialog.Description>
            <Input placeholder="프로젝트 이름" />
            <Dialog.Footer>
              <Dialog.Close render={<Button variant="outline">취소</Button>} />
              <Dialog.Close render={<Button variant="primary" onClick={() => log('Dialog: 생성 확인')}>생성</Button>} />
            </Dialog.Footer>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  ),
};

export default story;
