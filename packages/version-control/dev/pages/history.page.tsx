import { callApi, type BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { createFileTreeProvider } from 'navigator/files';
import { TreeView } from 'navigator/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createVersionControl, readWorkspace, type Checkpoint, type CheckpointStorage, type ReviewSession } from '../../src/index';
import { CheckpointTimeline, ReviewView } from '../../src/react';
import { useApply } from '../ApplyFlow';
import { renderMarkdown, useBookTheme } from '../bookKit';
import { readBlocks } from '../documentBlocks';
import { workspaceBefore } from '../samples';
import { hostOf, memoryWorkspace } from '../workspace';

const call = <T,>(method: string, input?: unknown) => callApi<T>('/api/checkpoints', method, input);
/** 앱에서 Electron IPC가 할 일을 개발 서버가 대신한다 */
const storage: CheckpointStorage = {
  list: () => call('list'),
  save: (checkpoint) => call('save', { checkpoint }),
  remove: (id) => call('remove', { id }),
  hasContent: (hash) => call('hasContent', { hash }),
  async readContent(hash) {
    const base64 = await call<string | null>('readContent', { hash });
    return base64 === null ? null : Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
  },
  writeContent: (hash, bytes) => call('writeContent', { hash, base64: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')) }),
  keepContents: (hashes) => call('keepContents', { hashes: [...hashes] }),
};

/** 에이전트가 차례로 할 일 */
const STEPS: Array<{ label: string; reason: string; path: string; from: string; to: string }> = [
  { label: '회의 결정 반영', reason: '회의에서 정한 내용을 옮김', path: '기획/회의록.md', from: '- 되돌리기는 파일마다 한다', to: '- 되돌리기는 변경마다 한다' },
  { label: '요구사항 다듬기', reason: '표현을 분명하게 고침', path: '기획/제품 요구사항.md', from: '모바일 앱은 만들지 않는다.', to: '모바일 앱은 첫 버전에서 만들지 않는다.' },
  { label: '구조 설명 보충', reason: '검토 화면 자리를 설명함', path: '개발/구조.md', from: '화면은 창 하나에 여러 탭을 둔다.', to: '화면은 창 하나에 여러 탭을 둔다. 검토 화면도 탭이다.' },
];

function HistoryDemo({ log }: { log: (message: string) => void }) {
  const theme = useBookTheme();
  const { files, host, tree } = useMemo(() => {
    const files = memoryWorkspace(workspaceBefore);
    return { files, host: hostOf(files), tree: createFileTreeProvider(files) };
  }, []);
  // 앱을 다시 켜면 엔진은 새로 만들어지고 디스크에 남은 것만 이어진다
  const [run, setRun] = useState(1);
  const vc = useMemo(() => createVersionControl(storage, { readBlocks }), [run]);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [comparing, setComparing] = useState<{ id: string; session: ReviewSession }>();
  const [busy, setBusy] = useState(false);
  const step = useRef(0);

  const act = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      log(`실패: ${(error as Error).message}`);
    }
    setBusy(false);
  }, [log]);
  const reload = useCallback(async () => setCheckpoints(await vc.checkpoints.list()), [vc]);
  useEffect(() => void act(reload), [act, reload]);

  const compare = async (id: string, previous?: ReviewSession) => setComparing({ id, session: await vc.checkpoints.review(id, await readWorkspace(host), { previous: previous?.getState() }) });
  const { run: apply, conflictView } = useApply(vc, host, log, () => comparing && void act(() => compare(comparing.id, comparing.session)));
  const agentStep = async () => {
    const next = STEPS[step.current % STEPS.length]!;
    if (checkpoints.length === 0) await vc.checkpoints.create(await readWorkspace(host), { label: '에이전트 시작 전' });
    const text = (await host.read(next.path)) as string | null;
    if (text === null) return log(`${next.path}: 파일이 없습니다`);
    await files.writeFile(next.path, text.includes(next.from) ? text.replace(next.from, next.to) : `${text}\n${next.reason}.\n`);
    step.current += 1;
    const made = await vc.checkpoints.create(await readWorkspace(host), { label: next.label, authorType: 'agent', reason: next.reason });
    log(`${made.id} 저장: ${next.label}`);
    setComparing(undefined);
    await reload();
  };
  const restore = async (id: string) => {
    const { result, safety } = await vc.restore(host, id);
    log(result.ok ? `${id} 시점으로 복원. 복원 전 모습은 ${safety.id}에 있습니다` : `복원 실패: ${result.error}`);
    setComparing(undefined);
    await reload();
  };
  return (
    <>
      <div className="db-row">
        <Button size="sm" disabled={busy} onClick={() => void act(agentStep)}>에이전트 작업 한 번</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(async () => {
          await files.moveToTrash('기획/옛 계획.md');
          log('기획/옛 계획.md를 지웠습니다');
          setComparing(undefined);
        })}>파일 하나 지우기</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => {
          setCheckpoints([]);
          setComparing(undefined);
          setRun(run + 1);
          log('앱을 다시 켰습니다');
        }}>앱 다시 켜기</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(async () => {
          const gone = await vc.checkpoints.prune(2);
          log(gone.length ? `정리함: ${gone.join(', ')}` : '정리할 것이 없습니다');
          setComparing(undefined);
          await reload();
        })}>최근 2개만 남기기</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(async () => {
          await call('clear');
          setComparing(undefined);
          await reload();
        })}>모두 비우기</Button>
      </div>
      <div className="vc-history">
        <div className="db-pane">
          <CheckpointTimeline checkpoints={checkpoints} selected={comparing?.id} onCompare={(id) => void act(() => compare(id))} onRestore={(id) => void act(() => restore(id))} />
        </div>
        <div className="db-pane">
          <strong>지금 작업 폴더</strong>
          <div className="vc-tree">
            <TreeView provider={tree} label="지금 작업 폴더" initialExpanded={['기획', '개발']} />
          </div>
        </div>
      </div>
      {conflictView ?? (comparing && (
        <div className="vc-demo">
          <ReviewView key={comparing.id} session={comparing.session} renderMarkdown={renderMarkdown} theme={theme} onApply={(operations) => void act(() => apply(operations))} />
        </div>
      ))}
    </>
  );
}

export default {
  group: '시점',
  order: 3,
  title: '체크포인트와 복원',
  badge: '실제 디스크',
  exportPath: 'version-control/node',
  description:
    '에이전트가 일할 때마다 폴더 전체의 모습이 디스크에 남습니다. 앱을 다시 켜도 이어지고, 어느 시점이든 지금과 비교해 일부만 거절(부분 복원)하거나 통째로 복원합니다. 복원하기 전 모습은 저절로 남아 다시 돌아올 수 있습니다.',
  spec: [
    { name: 'createDiskStorage', type: '(folder) => CheckpointStorage', description: '같은 내용은 한 번만, 압축해 저장한다' },
    { name: 'checkpoints.create', type: '(files, { label, reason }) => Promise', description: '지금 모습을 남긴다' },
    { name: 'checkpoints.review', type: '(before, after) => Promise<ReviewSession>', description: '두 시점, 또는 한 시점과 지금' },
    { name: 'restore', type: '(host, id, { paths }) => Promise', description: '통째로 또는 고른 파일만' },
  ],
  render: (log) => <HistoryDemo log={log} />,
} satisfies BookPage;
