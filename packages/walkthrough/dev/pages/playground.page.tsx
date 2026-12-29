import '../../src/view/walkthrough.css';
import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { Walkthrough, type Tour } from '../../src/index';

const tour: Tour = {
  id: 'demo',
  title: '처음 안내',
  steps: [
    { id: 'hello', title: '반갑습니다', body: '단추 셋을 둘러봅니다.' },
    { id: 'files', target: '[data-tour="files"]', title: '파일', body: '문서가 여기 모입니다.' },
    { id: 'gone', target: '[data-tour="gone"]', title: '없는 단추', body: '화면에 없으므로 지나갑니다.' },
    { id: 'new', target: '[data-tour="new"]', title: '새 문서', body: '직접 눌러 보세요.', advance: 'click' },
    { id: 'end', title: '끝', body: '언제든 도움말에서 다시 볼 수 있습니다.' },
  ],
};
function Playground() {
  const [isOpen, setOpen] = useState(false);
  const [log, setLog] = useState('아직 안 봄');
  return (
    <div className="db-pane">
      <Button size="sm" onClick={() => setOpen(true)}>안내 시작</Button> <Button size="sm" variant="outline" data-tour="files">파일</Button> <Button size="sm" variant="outline" data-tour="new" onClick={() => setLog('새 문서를 누름')}>새 문서</Button>
      <p role="status">{log}</p>
      {isOpen && <Walkthrough tour={tour} onClose={(how) => { setOpen(false); setLog(`${log} · ${how === 'finished' ? '다 봄' : '그만둠'}`); }} />}
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '단추를 짚어 주기', badge: 'live', exportPath: 'walkthrough',
  description: '짚은 단추를 눌러 보면 다음으로 넘어갑니다.',
  render: () => <Playground />,
} satisfies BookPage;
