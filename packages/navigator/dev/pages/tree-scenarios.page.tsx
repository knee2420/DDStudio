import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useRef, useState } from 'react';
import type { TreeStore } from '../../src/index';
import { TreeView } from '../../src/react';
import { createMemoryTreeProvider } from '../../src/testkit/index';
import '../dev.css';

const SAMPLE = {
  기획: { '요구사항.md': null, 화면: { '첫 화면.md': null, '설정.md': null } },
  개발: { '구조.md': null, '일정.md': null },
  '빈 폴더': {},
  'README.md': null,
};

function TreeDemo({ log }: { log: (message: string) => void }) {
  const tree = useRef<TreeStore>(null);
  const [provider] = useState(() => createMemoryTreeProvider(SAMPLE));
  const [slow, setSlow] = useState(false);
  const [seq, setSeq] = useState(1);
  return (
    <>
      <div className="db-row">
        <Button size="sm" onClick={() => (provider.setDelay(slow ? 0 : 800), setSlow(!slow))}>느린 응답: {slow ? '켬' : '끔'}</Button>
        <Button size="sm" onClick={() => (provider.failNext('연결이 끊겼습니다'), log('다음 요청 하나가 실패합니다'))}>다음 요청 실패</Button>
        <Button size="sm" onClick={() => (provider.add(null, `새 문서 ${seq}.md`), setSeq(seq + 1))}>바깥에서 추가</Button>
        <Button size="sm" onClick={() => tree.current?.refresh()}>전체 다시 읽기</Button>
        <Button size="sm" onClick={() => void tree.current?.reveal(provider.idOf('설정.md')).then((found) => log(`찾아가기: ${found}`))}>깊은 항목 찾아가기</Button>
      </div>
      <div className="nav-demo">
        <TreeView
          ref={tree}
          provider={provider}
          onOpen={(item) => log(`열기: ${item.label}`)}
          onSelect={(items) => log(`선택: ${items.map((item) => item.label).join(', ')}`)}
          menu={(items) => {
            const [first] = items;
            if (!first) return [{ id: 'new', label: '새 문서', onSelect: () => void provider.add(null, '빈 곳에서 만든 문서.md') }];
            return [
              { id: 'rename', label: '이름 바꾸기', shortcut: 'F2', disabled: items.length > 1, onSelect: () => tree.current?.startRename(first.id) },
              'separator',
              { id: 'delete', label: `지우기 (${items.length}개)`, danger: true, onSelect: () => items.forEach((item) => provider.remove(item.id)) },
            ];
          }}
        />
      </div>
    </>
  );
}

export default {
  group: '트리',
  order: 1,
  title: 'Tree Scenarios',
  badge: '느림·실패·변경',
  exportPath: 'navigator/react',
  description: '느린 응답, 실패, 바깥 변경을 직접 일으켜 보며 펼침과 선택이 유지되는지 확인합니다. F2로 이름을 바꾸고, 끌어서 옮기고, 우클릭으로 메뉴를 엽니다.',
  spec: [
    { name: 'provider', type: 'TreeProvider', description: '내용을 대는 쪽. rename·move가 없으면 그 조작이 빠진다' },
    { name: 'ref', type: 'TreeStore', description: 'refresh · reveal · startRename을 밖에서 부른다' },
    { name: 'onOpen', type: '(item) => void', description: '누르거나 Enter로 열 때' },
    { name: 'menu', type: '(items) => TreeMenuEntry[]', description: '우클릭 메뉴. 빈 곳이면 빈 배열이 온다' },
    { name: 'initialExpanded', type: 'string[]', description: '저장해 둔 펼침 상태' },
  ],
  render: (log) => <TreeDemo log={log} />,
} satisfies BookPage;
