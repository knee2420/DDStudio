import { Pressable } from '../../../src/core/inputs/pressable';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 14,
  title: 'Pressable',
  tier: 'Tier 1',
  basePart: '@base-ui/react/button',
  exportPath: "import { Pressable } from 'design-kit/core/inputs/pressable';",
  description: '단추처럼 생기지 않은 누르는 것. 목록의 한 줄, 글 속의 링크, 카드 통째.',
  tuningNotes: [
    '스타일의 세기가 0이라 쓰는 쪽의 클래스가 언제나 이깁니다.',
    '단추로 보여야 하면 Button, 그림만 있으면 IconButton을 씁니다.',
  ],
  propsSpec: [
    { name: 'variant', type: "'plain' | 'row' | 'text'", defaultValue: "'plain'", description: '바탕만 / 목록의 한 줄 / 글 속의 링크' },
    { name: 'aria-pressed', type: 'boolean', description: 'row에서 고른 줄을 칠한다' },
    { name: 'disabled', type: 'boolean', defaultValue: 'false', description: '비활성 상태' },
  ],
  render: (log) => (
    <div style={{ display: 'grid', gap: '12px', width: '260px' }}>
      <div>
        <Pressable variant="row" onClick={() => log('첫 줄')}>보고서.md</Pressable>
        <Pressable variant="row" aria-pressed onClick={() => log('고른 줄')}>회의록.md</Pressable>
        <Pressable variant="row" disabled>열 수 없는 것</Pressable>
      </div>
      <p style={{ margin: 0 }}>
        근거는 <Pressable variant="text" onClick={() => log('글 속의 링크')}>3쪽의 표</Pressable>입니다.
      </p>
      <Pressable style={{ padding: '12px', border: '1px solid var(--dd-border)' }} onClick={() => log('카드')}>
        통째로 누르는 카드
      </Pressable>
    </div>
  ),
};

export default story;
