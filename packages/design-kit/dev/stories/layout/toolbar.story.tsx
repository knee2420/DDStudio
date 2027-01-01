import { AlignLeft, Bold, Italic, Link2 } from 'lucide-react';
import { Button } from '../../../src/core/inputs/button';
import { Toolbar } from '../../../src/core/layout/toolbar';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'layout',
  order: 1,
  title: 'Toolbar',
  tier: 'Tier 1',
  basePart: '@base-ui/react/toolbar',
  exportPath: "import { Toolbar } from 'design-kit/core/layout/toolbar';",
  description: '선택 플로팅 툴바, 헤더 액션 바, 방향키 탐색 지원.',
  propsSpec: [{ name: 'variant', type: "'floating' | 'bar'", defaultValue: "'floating'", description: '떠 있는 막대 / 칸을 가로지르는 막대' }],
  render: (log) => (
    <div style={{ display: 'grid', gap: '12px' }}>
    <Toolbar.Root variant="bar" aria-label="원문 막대">
      <Toolbar.Item render={<Button size="xs" variant="ghost" />} onClick={() => log('Toolbar: Item')}>요약</Toolbar.Item>
      <Toolbar.Item render={<Button size="xs" variant="ghost" />}>댓글</Toolbar.Item>
    </Toolbar.Root>
    <Toolbar.Root aria-label="편집 툴바">
      <Toolbar.Group>
        <Toolbar.Button aria-label="굵게" onClick={() => log('Toolbar: Bold')}><Bold size={14} /></Toolbar.Button>
        <Toolbar.Button aria-label="기울임" onClick={() => log('Toolbar: Italic')}><Italic size={14} /></Toolbar.Button>
      </Toolbar.Group>
      <Toolbar.Separator />
      <Toolbar.Group>
        <Toolbar.Button aria-label="정렬" onClick={() => log('Toolbar: Align')}><AlignLeft size={14} /></Toolbar.Button>
        <Toolbar.Button aria-label="링크" onClick={() => log('Toolbar: Link')}><Link2 size={14} /></Toolbar.Button>
      </Toolbar.Group>
    </Toolbar.Root>
    </div>
  ),
};

export default story;
