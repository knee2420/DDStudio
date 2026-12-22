import { ChevronRight } from 'lucide-react';
import { Collapsible } from '../../../src/core/layout/collapsible';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 4,
  title: 'Collapsible',
  tier: 'Tier 2',
  basePart: '@base-ui/react/collapsible',
  exportPath: "import { Collapsible } from 'design-kit/core/layout/collapsible';",
  description: '단일 영역 접기/펼치기.',
  render: (log) => (
    <Collapsible.Root onOpenChange={(o) => log(`Collapsible: ${o}`)}>
      <Collapsible.Trigger>
        <ChevronRight size={14} /> 세부 로그 펼치기
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <div style={{ padding: '8px 12px', color: 'var(--dd-muted)' }}>실행 단계 상세 내용입니다.</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  ),
};

export default story;
