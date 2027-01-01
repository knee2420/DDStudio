import { useState } from 'react';
import { ResizeHandle } from '../../../src/core/layout/resize-handle';
import type { StoryMeta } from '../../story';

function Demo({ log }: { log: (message: string) => void }) {
  const [width, setWidth] = useState(200);
  return (
    <aside style={{ position: 'relative', width, height: '120px', padding: '12px', border: '1px solid var(--dd-border)' }}>
      너비 {width}px
      <ResizeHandle label="칸의 너비" value={width} min={140} max={360} initialValue={200} onChange={setWidth} onCommit={(next) => log(`저장할 너비: ${next}`)} />
    </aside>
  );
}

const story: StoryMeta = {
  group: 'layout',
  order: 8,
  title: 'ResizeHandle',
  tier: 'Tier 1',
  basePart: "role='separator'",
  exportPath: "import { ResizeHandle } from 'design-kit/core/layout/resize-handle';",
  description: '칸의 가장자리를 끌어 크기를 바꾼다. 화살표 글쇠로 16px씩, 두 번 눌러 처음 크기로.',
  tuningNotes: ['position이 있는 칸 안에 둡니다.'],
  propsSpec: [
    { name: 'value / min / max', type: 'number', description: '지금의 크기와 한도(px)' },
    { name: 'edge', type: "'left' | 'right' | 'top' | 'bottom'", defaultValue: "'right'", description: '칸의 어느 쪽 가장자리인가' },
    { name: 'initialValue', type: 'number', description: '두 번 눌러 되돌릴 크기' },
    { name: 'onChange', type: '(next) => void', description: '끄는 동안에도 온다' },
    { name: 'onCommit', type: '(next) => void', description: '다 바꾼 뒤 한 번' },
  ],
  render: (log) => <Demo log={log} />,
};

export default story;
