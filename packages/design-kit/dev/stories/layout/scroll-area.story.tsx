import { ScrollArea } from '../../../src/core/layout/scroll-area';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 5,
  title: 'ScrollArea',
  tier: 'Tier 2',
  basePart: '@base-ui/react/scroll-area',
  exportPath: "import { ScrollArea } from 'design-kit/core/layout/scroll-area';",
  description: '사이드바·메뉴·목록 커스텀 스크롤 영역.',
  render: () => (
    <ScrollArea.Root style={{ width: '260px', height: '140px', border: '1px solid var(--dd-border)', borderRadius: 'var(--dd-radius-md)' }}>
      <ScrollArea.Viewport>
        <ScrollArea.Content style={{ padding: '8px 12px' }}>
          {Array.from({ length: 14 }, (_, i) => (
            <div key={i} style={{ padding: '4px 0', borderBottom: '1px solid var(--dd-border)' }}>
              스크롤 항목 #{i + 1}
            </div>
          ))}
        </ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar orientation="vertical">
        <ScrollArea.Thumb />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  ),
};

export default story;
