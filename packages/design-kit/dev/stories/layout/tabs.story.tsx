import { Tabs } from '../../../src/core/layout/tabs';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 2,
  title: 'Tabs',
  tier: 'Tier 1',
  basePart: '@base-ui/react/tabs',
  exportPath: "import { Tabs } from 'design-kit/core/layout/tabs';",
  description: '설정 탭, 인스펙터 탭, 사이드 패널 전환 (line / pill / plain 변형, sm / md 크기).',
  render: (log) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '360px' }}>
      <Tabs.Root defaultValue="general" onValueChange={(v) => log(`Tabs line: ${v}`)}>
        <Tabs.List variant="line">
          <Tabs.Tab value="general">일반</Tabs.Tab>
          <Tabs.Tab value="tokens">토큰</Tabs.Tab>
          <Tabs.Tab value="keys">단축키</Tabs.Tab>
          <Tabs.Indicator />
        </Tabs.List>
        <Tabs.Panel value="general">일반 설정 패널</Tabs.Panel>
        <Tabs.Panel value="tokens">토큰 설정 패널</Tabs.Panel>
        <Tabs.Panel value="keys">단축키 설정 패널</Tabs.Panel>
      </Tabs.Root>

      <Tabs.Root defaultValue="preview" onValueChange={(v) => log(`Tabs pill: ${v}`)}>
        <Tabs.List variant="pill">
          <Tabs.Tab value="preview">미리보기</Tabs.Tab>
          <Tabs.Tab value="spec">명세</Tabs.Tab>
          <Tabs.Indicator />
        </Tabs.List>
        <Tabs.Panel value="preview">미리보기 뷰</Tabs.Panel>
        <Tabs.Panel value="spec">명세 표 뷰</Tabs.Panel>
      </Tabs.Root>

      <Tabs.Root defaultValue="all" onValueChange={(v) => log(`Tabs plain: ${v}`)}>
        <Tabs.List variant="plain" size="sm">
          <Tabs.Tab value="all">모든 문서</Tabs.Tab>
          <Tabs.Tab value="here">이 문서</Tabs.Tab>
          <Tabs.Tab value="locked" disabled>잠김</Tabs.Tab>
        </Tabs.List>
      </Tabs.Root>
    </div>
  ),
};

export default story;
