import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { createFileTreeProvider } from 'navigator/files';
import { TreeView } from 'navigator/react';
import { useMemo, useState } from 'react';
import { createVersionControl, readWorkspace, type ReviewSession } from '../../src/index';
import { ReviewView } from '../../src/react';
import { useApply } from '../ApplyFlow';
import { renderMarkdown, useBookTheme } from '../bookKit';
import { readBlocks } from '../documentBlocks';
import { reasons, workspaceAfter, workspaceBefore } from '../samples';
import { hostOf, memoryWorkspace } from '../workspace';

const toFiles = (files: typeof workspaceBefore) => Object.entries(files).map(([path, content]) => ({ path, content }));

function ReviewDemo({ log }: { log: (message: string) => void }) {
  const theme = useBookTheme();
  const [round, setRound] = useState(0);
  const { vc, files, host, tree } = useMemo(() => {
    const files = memoryWorkspace(workspaceAfter);
    return { vc: createVersionControl(undefined, { readBlocks }), files, host: hostOf(files), tree: createFileTreeProvider(files) };
  }, [round]);
  const first = useMemo(() => vc.review(toFiles(workspaceBefore), toFiles(workspaceAfter), { annotations: reasons }), [vc]);
  const [later, setLater] = useState<{ vc: typeof vc; session: ReviewSession }>();
  const session = later?.vc === vc ? later.session : first;
  const [opened, setOpened] = useState<{ path: string; text: string }>();

  const reload = async () => setLater({ vc, session: vc.review(toFiles(workspaceBefore), await readWorkspace(host), { annotations: reasons, previous: session.getState() }) });
  const { run, conflictView } = useApply(vc, host, log, () => void reload());
  const replace = async (path: string, from: string, to: string) => {
    const text = await host.read(path);
    if (typeof text !== 'string' || !text.includes(from)) return log(`${path}: 이미 바뀌어 있습니다`);
    await files.simulateExternalWrite(path, text.replace(from, to));
    log(`밖에서 고침: ${path}`);
  };
  return (
    <>
      <div className="db-row">
        <Button size="sm" variant="outline" onClick={() => void replace('기획/제품 요구사항.md', '지니 | 변경마다', '바다 | 변경마다')}>같은 줄을 밖에서 고치기</Button>
        <Button size="sm" variant="outline" onClick={() => void replace('개발/구조.md', '패키지끼리는 서로를 모른다.', '패키지끼리는 서로를 가져다 쓰지 않는다.')}>다른 줄을 밖에서 고치기</Button>
        <Button size="sm" variant="ghost" onClick={() => setRound(round + 1)}>처음부터</Button>
      </div>
      {conflictView ?? (
        <div className="vc-demo">
          <ReviewView key={round} session={session} renderMarkdown={renderMarkdown} theme={theme} onApply={(operations) => void run(operations)} />
        </div>
      )}
      <div className="db-compare">
        <div className="db-pane">
          <strong>지금 작업 폴더</strong>
          <div className="vc-tree">
            <TreeView provider={tree} label="지금 작업 폴더" initialExpanded={['기획', '개발', '보관', '그림']} onOpen={(item) => void host.read(item.id).then((content) => setOpened({ path: item.id, text: typeof content === 'string' ? content : '(그림)' }))} />
          </div>
        </div>
        <div className="db-pane">
          <strong>{opened?.path ?? '파일을 열면 지금 내용이 보입니다'}</strong>
          <pre className="db-pre db-pre-tall" aria-label="지금 내용">{opened?.text}</pre>
        </div>
      </div>
    </>
  );
}

export default {
  group: '검토',
  order: 1,
  title: '에이전트 작업 검토',
  badge: '파일 9개',
  exportPath: 'version-control/react',
  description:
    '에이전트가 문서, 아웃라인, 설정, 코드, 그림을 한꺼번에 고친 상황입니다. 변경마다 수락하거나 거절하고, 거절한 것만 아래 작업 폴더에서 되돌립니다. 적용하기 전에 밖에서 고치기를 누르면 저절로 합쳐지는 경우와 충돌하는 경우를 볼 수 있습니다.',
  spec: [
    { name: 'session', type: 'ReviewSession', description: 'vc.review()가 만든다. 결정과 되돌리기를 기억한다' },
    { name: 'renderMarkdown', type: '(markdown) => ReactNode', description: '문서를 그리는 자리. 앱이 읽기 전용 편집기를 넣는다' },
    { name: 'onApply', type: '(operations) => void', description: '거절한 것을 파일에 반영할 일. prepare → apply로 넘긴다' },
  ],
  render: (log) => <ReviewDemo log={log} />,
} satisfies BookPage;
