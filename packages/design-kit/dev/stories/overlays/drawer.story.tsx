import { Button } from '../../../src/core/inputs/button';
import { Drawer } from '../../../src/core/overlays/drawer';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 8,
  title: 'Drawer',
  tier: 'Tier 2',
  basePart: '@base-ui/react/drawer',
  exportPath: "import { Drawer } from 'design-kit/core/overlays/drawer';",
  description: '보조 상세 패널, 승인 이력/검토 서랍.',
  render: (log) => (
    <Drawer.Root onOpenChange={(o) => log(`Drawer: ${o}`)}>
      <Drawer.Trigger render={<Button variant="outline">상세 패널 열기</Button>} />
      <Drawer.Portal>
        <Drawer.Backdrop />
        <Drawer.Viewport>
          <Drawer.Popup>
            <Drawer.Title>검토 이력</Drawer.Title>
            <Drawer.Description>최근 변경 사항 및 작업 내역을 확인합니다.</Drawer.Description>
            <Drawer.Close render={<Button variant="subtle">닫기</Button>} />
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  ),
};

export default story;
