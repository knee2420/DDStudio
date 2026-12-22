import { ContextMenu } from '../../../src/core/overlays/context-menu';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'overlays',
  order: 2,
  title: 'ContextMenu',
  tier: 'Tier 1',
  basePart: '@base-ui/react/context-menu',
  exportPath: "import { ContextMenu } from 'design-kit/core/overlays/context-menu';",
  description: '파일 탐색기 · 탭 · 캔버스 우클릭 메뉴.',
  render: (log) => (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        style={{
          padding: '24px 32px',
          border: '1px dashed var(--dd-border-strong)',
          borderRadius: 'var(--dd-radius-md)',
          background: 'var(--dd-panel)',
        }}
      >
        이 영역에서 마우스 오른쪽 버튼을 클릭하세요
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner>
          <ContextMenu.Popup>
            <ContextMenu.Item onClick={() => log('ContextMenu: 이름 바꾸기')}>이름 바꾸기</ContextMenu.Item>
            <ContextMenu.Item onClick={() => log('ContextMenu: 경로 복사')}>경로 복사</ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item variant="danger" onClick={() => log('ContextMenu: 삭제')}>삭제</ContextMenu.Item>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  ),
};

export default story;
