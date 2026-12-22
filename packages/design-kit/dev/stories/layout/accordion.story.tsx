import { Accordion } from '../../../src/core/layout/accordion';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 3,
  title: 'Accordion',
  tier: 'Tier 2',
  basePart: '@base-ui/react/accordion',
  exportPath: "import { Accordion } from 'design-kit/core/layout/accordion';",
  description: '사이드바 섹션 및 단계별 정보 접기/펼치기.',
  render: (log) => (
    <div style={{ width: '340px' }}>
      <Accordion.Root defaultValue={['one']} onValueChange={(v) => log(`Accordion: ${JSON.stringify(v)}`)}>
        <Accordion.Item value="one">
          <Accordion.Header>
            <Accordion.Trigger>계층 분리 규칙</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>design-kit 조각끼리는 서로 가져오지 않고 tokens만 공유합니다.</Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value="two">
          <Accordion.Header>
            <Accordion.Trigger>포지셔닝 제어</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>Base UI Floating UI 기반 충돌 방지를 기본 적용합니다.</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    </div>
  ),
};

export default story;
