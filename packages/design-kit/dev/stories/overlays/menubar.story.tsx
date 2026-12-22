import { Menu } from '../../../src/core/overlays/menu';
import { Menubar } from '../../../src/core/overlays/menubar';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 10,
  title: 'Menubar',
  tier: 'Tier 3',
  basePart: '@base-ui/react/menubar',
  exportPath: "import { Menubar } from 'design-kit/core/overlays/menubar';",
  description: '상단 앱 메뉴 바 (Electron 커스텀 타이틀바 사용 시).',
  render: (log) => (
    <Menubar>
      <Menu.Root>
        <Menu.Trigger className="dd-menubar-trigger">파일</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item onClick={() => log('Menubar: 새 문서')}>새 문서</Menu.Item>
              <Menu.Item onClick={() => log('Menubar: 열기')}>열기...</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <Menu.Root>
        <Menu.Trigger className="dd-menubar-trigger">보기</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item onClick={() => log('Menubar: 사이드바 전환')}>사이드바 전환</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </Menubar>
  ),
};

export default story;
