import { ChevronRight } from 'lucide-react';
import { Collapsible, Disclosure } from '../../../src/core/layout/collapsible';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 4,
  title: 'Collapsible',
  tier: 'Tier 2',
  basePart: '@base-ui/react/collapsible',
  exportPath: "import { Collapsible } from 'design-kit/core/layout/collapsible';",
  description: '단일 영역 접기/펼치기.',
  tuningNotes: ['한 줄을 눌러 펼치기만 하면 Disclosure 하나로 씁니다.'],
  render: (log) => (
    <div style={{ display: 'grid', gap: '12px' }}>
    <Disclosure summary="근거가 필요 없는 것 3" onOpenChange={(open) => log(`Disclosure: ${open}`)}>펼친 내용입니다.</Disclosure>
    <Collapsible.Root onOpenChange={(o) => log(`Collapsible: ${o}`)}>
      <Collapsible.Trigger>
        <ChevronRight size={14} /> 세부 로그 펼치기
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <div style={{ padding: '8px 12px', color: 'var(--dd-muted)' }}>실행 단계 상세 내용입니다.</div>
      </Collapsible.Panel>
    </Collapsible.Root>
    </div>
  ),
};

export default story;
