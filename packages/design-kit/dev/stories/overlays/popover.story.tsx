import { Button } from '../../../src/core/inputs/button';
import { Input } from '../../../src/core/inputs/input';
import { Popover } from '../../../src/core/overlays/popover';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 3,
  title: 'Popover',
  tier: 'Tier 1',
  basePart: '@base-ui/react/popover',
  exportPath: "import { Popover } from 'design-kit/core/overlays/popover';",
  description: '링크 입력 폼, 옵션 팔레트, 빠른 설정 팝업.',
  render: (log) => (
    <Popover.Root onOpenChange={(o) => log(`Popover: ${o}`)}>
      <Popover.Trigger render={<Button variant="outline">링크 편집</Button>} />
      <Popover.Portal>
        <Popover.Positioner>
          <Popover.Popup style={{ width: '260px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <Popover.Title>외부 링크</Popover.Title>
            <Popover.Description>연결할 주소를 입력하세요.</Popover.Description>
            <Input size="sm" placeholder="https://..." />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Popover.Close render={<Button variant="primary" size="sm">닫기</Button>} />
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  ),
};

export default story;
