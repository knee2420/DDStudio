import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createDocumentVersions, createMemoryDocumentStorage, createVersionControl, type DocumentVersion, type ReviewSession } from '../../src/index';
import { ReviewView } from '../../src/react';
import { useBookTheme, views } from '../bookKit';
import { readBlocks } from '../documentBlocks';

const START = '# 회의록\n\n되돌리기는 파일마다 한다.\n\n다음 회의는 12월 10일이다.\n';

function DocumentDemo({ log }: { log: (message: string) => void }) {
  const theme = useBookTheme();
  const documents = useMemo(() => createDocumentVersions(createMemoryDocumentStorage()), []);
  const engine = useMemo(() => createVersionControl(undefined, { readBlocks }), []);
  const [path, setPath] = useState('기획/회의록.md');
  const [text, setText] = useState(START);
  const [label, setLabel] = useState('');
  const [versions, setVersions] = useState<readonly DocumentVersion[]>([]);
  const [session, setSession] = useState<ReviewSession>();
  const reload = useCallback(async () => setVersions(await documents.list(path)), [documents, path]);
  useEffect(() => void reload(), [reload]);

  const save = async () => {
    const { version, outcome } = await documents.save(path, text, { label });
    log(outcome === 'same' ? `${version.label}에서 바뀐 것이 없습니다` : `${version.label} 저장`);
    setLabel('');
    await reload();
  };
  const compare = async (id: string, now = text) => setSession(engine.review([{ path, content: await documents.read(path, id) }], [{ path, content: now }]));
  const restore = async (id: string) => {
    setText((await documents.read(path, id)) as string);
    setSession(undefined);
    log(`${id}로 되돌림`);
    await reload();
  };
  const move = async () => {
    const next = path === '기획/회의록.md' ? '보관/12월 회의록.md' : '기획/회의록.md';
    await documents.move(path, next);
    setPath(next);
    log(`옮김: ${next}. 이력이 따라갑니다`);
  };
  return (
    <>
      <div className="db-row">
        <Input aria-label="버전의 이름" placeholder="비우면 차례로 붙습니다" value={label} onChange={(event) => setLabel(event.target.value)} />
        <Button size="sm" onClick={() => void save()}>버전 저장</Button>
        <Button size="sm" variant="outline" onClick={() => void move()}>문서 옮기기</Button>
      </div>
      <div className="vc-history">
        <div className="db-pane">
          <strong>{path}</strong>
          <textarea aria-label="지금 글" rows={9} style={{ width: '100%' }} value={text} onChange={(event) => setText(event.target.value)} />
        </div>
        <ol className="db-pane" aria-label="문서의 버전">
          {versions.toReversed().map(({ id, label: name }) => (
            <li key={id}>
              {name}{' '}
              <Button size="xs" variant="outline" onClick={() => void compare(id)}>지금과 비교</Button>{' '}
              <Button size="xs" variant="outline" onClick={() => void restore(id)}>이 버전으로</Button>
            </li>
          ))}
        </ol>
      </div>
      {session && (
        <div className="vc-demo">
          <ReviewView
            session={session}
            mode="revert"
            views={views}
            theme={theme}
            onApply={([operation]) => {
              if (operation?.type !== 'write' || typeof operation.content !== 'string') return;
              setText(operation.content);
              setSession(undefined);
              log('고른 곳만 되돌림');
            }}
          />
        </div>
      )}
    </>
  );
}

export default {
  group: '시점',
  order: 4,
  title: '문서 하나의 버전',
  badge: '메모리',
  exportPath: 'version-control',
  description: '작업 폴더 전체의 체크포인트와 따로, 문서마다 버전이 쌓입니다. 이름을 붙여 남기고, 지금 글과 견주어 고른 곳만 되돌리거나 통째로 되돌립니다. 문서를 옮겨도 이력이 따라갑니다.',
  spec: [
    { name: 'createDocumentVersions', type: '(storage) => DocumentVersions', description: '메모리는 createMemoryDocumentStorage, 디스크는 ./node의 createDocumentStorage' },
    { name: 'save', type: '(path, content, { label }) => Promise', description: '마지막과 같은 글이면 새로 만들지 않는다' },
    { name: 'move', type: '(from, to) => Promise', description: '문서나 폴더를 옮긴 뒤에 부른다' },
    { name: 'ReviewView mode="revert"', type: "'decide' | 'revert'", description: '수락·거절 없이 되돌리기만. 누르면 바로 onApply로 넘긴다' },
  ],
  render: (log) => <DocumentDemo log={log} />,
} satisfies BookPage;
