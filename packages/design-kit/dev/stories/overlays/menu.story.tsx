import { Button } from '../../../src/core/inputs/button';
import { Menu } from '../../../src/core/overlays/menu';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 1,
  title: 'Menu',
  tier: 'Tier 1',
  basePart: '@base-ui/react/menu',
  exportPath: "import { Menu } from 'design-kit/core/overlays/menu';",
  description: '블록 액션 메뉴, 더보기(...) 메뉴, 파일/탭 액션 메뉴 (섹션·서브메뉴·단축키).',
  render: (log) => (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="outline">작업 메뉴</Button>} />
      <Menu.Portal>
        <Menu.Positioner>
          <Menu.Popup>
            <Menu.Group>
              <Menu.GroupLabel>작업</Menu.GroupLabel>
              <Menu.Item onClick={() => log('Menu: 복제')}>
                복제 <Menu.Shortcut>Ctrl+D</Menu.Shortcut>
              </Menu.Item>
              <Menu.CheckboxItem defaultChecked onCheckedChange={(c) => log(`Menu checkbox: ${c}`)}>
                자동 저장
              </Menu.CheckboxItem>
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger>내보내기</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Item onClick={() => log('Export: Markdown')}>Markdown (.md)</Menu.Item>
                      <Menu.Item onClick={() => log('Export: JSON')}>JSON (.json)</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Group>
            <Menu.Separator />
            <Menu.Item variant="danger" onClick={() => log('Menu: 삭제')}>삭제</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  ),
};

export default story;
