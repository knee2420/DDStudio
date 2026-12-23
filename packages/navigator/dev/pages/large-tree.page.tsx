import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useRef } from 'react';
import type { TreeProvider, TreeStore } from '../../src/index';
import { TreeView } from '../../src/react';
import '../dev.css';

const COUNT = 20_000;
const items = Array.from({ length: COUNT }, (_, index) => ({ id: `${index}`, label: `문서 ${index + 1}`, isFolder: false }));
const provider: TreeProvider = { getChildren: () => items };

function LargeDemo({ log }: { log: (message: string) => void }) {
  const tree = useRef<TreeStore>(null);
  return (
    <>
      <div className="db-row">
        <Button size="sm" onClick={() => void tree.current?.reveal('14999')}>15,000번째로</Button>
      </div>
      <div className="nav-demo">
        <TreeView ref={tree} provider={provider} label="큰 트리" onOpen={(item) => log(`열기: ${item.label}`)} />
      </div>
    </>
  );
}

export default {
  group: '트리',
  order: 2,
  title: 'Large Tree',
  badge: '20,000개',
  exportPath: 'navigator/react',
  description: '보이는 줄만 그립니다. 이름 바꾸기와 옮기기를 주지 않은 읽기 전용 Provider입니다.',
  render: (log) => <LargeDemo log={log} />,
} satisfies BookPage;
