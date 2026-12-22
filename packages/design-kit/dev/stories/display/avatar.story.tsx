import { Avatar } from '../../../src/core/display/avatar';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 3,
  title: 'Avatar',
  tier: 'Tier 2',
  basePart: '@base-ui/react/avatar',
  exportPath: "import { Avatar } from 'design-kit/core/display/avatar';",
  description: '사용자·에이전트·협업 참여자 아바타.',
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Avatar.Root size="sm"><Avatar.Fallback>DD</Avatar.Fallback></Avatar.Root>
      <Avatar.Root size="md"><Avatar.Fallback>AI</Avatar.Fallback></Avatar.Root>
      <Avatar.Root size="lg"><Avatar.Fallback>OP</Avatar.Fallback></Avatar.Root>
    </div>
  ),
};

export default story;
