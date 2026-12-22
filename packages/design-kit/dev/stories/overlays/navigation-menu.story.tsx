import { NavigationMenu } from '../../../src/core/overlays/navigation-menu';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 11,
  title: 'NavigationMenu',
  tier: 'Tier 3',
  basePart: '@base-ui/react/navigation-menu',
  exportPath: "import { NavigationMenu } from 'design-kit/core/overlays/navigation-menu';",
  description: '상단 탐색 메뉴.',
  render: () => (
    <NavigationMenu.Root>
      <NavigationMenu.List>
        <NavigationMenu.Item>
          <NavigationMenu.Trigger>가이드</NavigationMenu.Trigger>
          <NavigationMenu.Content>
            <div style={{ width: '220px' }}>디자인 토큰 및 경계 규칙 안내</div>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item>
          <NavigationMenu.Link href="#/tokens/tokens">토큰</NavigationMenu.Link>
        </NavigationMenu.Item>
      </NavigationMenu.List>
      <NavigationMenu.Portal>
        <NavigationMenu.Positioner>
          <NavigationMenu.Popup>
            <NavigationMenu.Viewport />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  ),
};

export default story;
