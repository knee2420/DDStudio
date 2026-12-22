import { Kbd } from '../../../src/core/display/kbd';
import { Button } from '../../../src/core/inputs/button';
import { Tooltip } from '../../../src/core/overlays/tooltip';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 4,
  title: 'Tooltip',
  tier: 'Tier 1',
  basePart: '@base-ui/react/tooltip',
  exportPath: "import { Tooltip } from 'design-kit/core/overlays/tooltip';",
  description: '아이콘 버튼 설명 + 단축키 힌트.',
  render: () => (
    <Tooltip.Root>
      <Tooltip.Trigger render={<Button variant="outline">명령 팔레트</Button>} />
      <Tooltip.Portal>
        <Tooltip.Positioner>
          <Tooltip.Popup>
            빠른 검색 <Kbd>Ctrl+K</Kbd>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  ),
};

export default story;
