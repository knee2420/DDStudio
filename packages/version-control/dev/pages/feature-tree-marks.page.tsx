import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import type { FileSystemProvider } from 'filesystem';
import { Files, GitCompare } from 'lucide-react';
import { createFileTreeProvider } from 'navigator/files';
import { TreeView } from 'navigator/react';
import type { TreeProvider } from 'navigator';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityBar } from 'workspace-layout/react';
import { createVersionControl, readWorkspace, type ChangeTracker, type ReviewSession, type VersionControl, type WorkspaceHost } from '../../src/index';
import { changeMarks, ReviewView } from '../../src/react';
import { renderMarkdown, useBookTheme } from '../bookKit';
import { readBlocks } from '../documentBlocks';
import { workspaceAfter, workspaceBefore } from '../samples';
import { hostOf, memoryWorkspace } from '../workspace';

interface Demo {
  files: FileSystemProvider;
  host: WorkspaceHost;
  vc: VersionControl;
  tracker: ChangeTracker;
  tree: TreeProvider;
  /** 다시 읽은 파일. 바뀐 것만 읽는지 볼 때 쓴다 */
  read: string[];
  /** 지금 모습을 새 기준으로 삼는다 */
  accept: () => Promise<void>;
  stop: () => void;
}

function setup(log: (message: string) => void): Demo {
  const files = memoryWorkspace(workspaceBefore);
  const real = hostOf(files);
  const read: string[] = [];
  const host: WorkspaceHost = { ...real, read: (path) => (read.push(path), real.read(path)) };
  const vc = createVersionControl(undefined, { readBlocks });
  const tracker = vc.trackChanges(host);
  const accept = async () => {
    const { id } = await vc.checkpoints.create(await readWorkspace(real), { label: '검토를 마친 모습' });
    await tracker.setBaseline(id);
    log(`${id}을 기준으로 삼았습니다`);
  };
  void accept().then(() => tracker.refresh());
  // 앱에서도 파일 감시를 이렇게 이으면 된다
  const stop = files.watch(null, (events) => void tracker.refresh(events.flatMap((event) => (event.oldPath ? [event.path, event.oldPath] : [event.path]))));
  return { files, host, vc, tracker, tree: createFileTreeProvider(files), read, accept, stop };
}

function AppLike({ demo: { tracker, tree, vc, host } }: { demo: Demo }) {
  const theme = useBookTheme();
  const { changes, baselineId, isReady } = useSyncExternalStore(tracker.subscribe, tracker.getState);
  const marks = useMemo(() => changeMarks(changes), [changes]);
  const [session, setSession] = useState<ReviewSession>();
  const [view, setView] = useState('files');
  const review = async () => {
    if (baselineId) setSession(await vc.checkpoints.review(baselineId, await readWorkspace(host)));
  };
  return (
    <div className="vc-app" data-ready={isReady && baselineId !== null}>
      <ActivityBar
        activeId={view}
        open
        onSelect={(id) => {
          setView(id);
          if (id === 'changes') void review();
        }}
        items={[
          { id: 'files', label: '파일', icon: <Files size={16} /> },
          { id: 'changes', label: '변경 사항', icon: <GitCompare size={16} />, count: changes.length },
        ]}
      />
      <div className="vc-app-tree">
        <TreeView provider={tree} label="작업 폴더" marks={marks} initialExpanded={['기획', '개발']} />
      </div>
      <div className="vc-app-main">
        {view === 'changes' && session ? <ReviewView session={session} renderMarkdown={renderMarkdown} theme={theme} readOnly /> : <p>왼쪽의 「변경 사항」을 누르면 바뀐 내용이 열립니다.</p>}
      </div>
    </div>
  );
}

const edit = async ({ files }: Demo, path: string, text = '\n덧붙인 줄입니다.\n') => void (await files.writeFile(path, (await files.readFile(path)).content + text));
/** 에이전트가 여러 파일을 한꺼번에 고친 것처럼 */
const agentWork = async ({ files }: Demo) => {
  for (const path of Object.keys(workspaceBefore)) if (!(path in workspaceAfter) && (await files.exists(path))) await files.moveToTrash(path);
  for (const [path, content] of Object.entries(workspaceAfter)) await files.writeBytes(path, typeof content === 'string' ? new TextEncoder().encode(content) : content);
};

type T = Tester<Demo>;
const row = (t: T, id: string) => t.all(`[data-tree-id="${id}"]`)[0];
/** 트리 한 줄의 표시. 예: "노랑 M", "초록 점", "표시 없음" */
const TONES: Record<string, string> = { warning: '노랑', success: '초록', danger: '빨강', info: '파랑' };
const mark = (t: T, id: string): string => {
  const line = row(t, id);
  if (!line) return '(줄이 없음)';
  const tone = line.dataset.tone;
  return tone ? `${TONES[tone]} ${line.querySelector('.dd-nav-tree-mark')?.textContent || '점'}` : '표시 없음';
};
const count = (t: T) => t.text('.dd-ws-activity-count') || '0';
const ready = (t: T) => t.expect('처음에는 아무 표시도 없다', () => (t.all('.vc-app[data-ready=true]').length ? `표시 ${t.all('[data-tone]').length}개` : '읽는 중'), (value) => value === '표시 0개');
const see = (t: T, id: string, expected: string) => t.expect(`「${id}」: ${expected}`, () => mark(t, id), (value) => value === expected);
const total = (t: T, expected: string) => t.expect(`「변경 사항」의 개수: ${expected}`, () => count(t), (value) => value === expected);

const page = featurePages<Demo, Feature<Demo>>({
  group: '파일 트리',
  exportPath: 'version-control · trackChanges / version-control/react · changeMarks',
  setup: (_feature, log) => setup(log),
  render: (demo) => <AppLike demo={demo} />,
  dispose: (demo) => demo.stop(),
});

export default page({
  order: 1,
  title: '트리의 변경 표시',
  does: '기준 시점과 견주어 바뀐 파일의 이름에 색과 글자를 붙이고, 그 위 폴더에 점을 붙이고, 바뀐 파일 수를 활동 막대에 보여 줍니다. 파일이 바뀌면 바로 따라갑니다.',
  cannot: '지운 파일은 트리에 줄이 없으므로 위 폴더의 점과 개수로만 알 수 있습니다. 누가 고쳤는지는 구별하지 않습니다.',
  ours: 'trackChanges(추적), changeMarks(표시로 바꾸기), TreeView의 marks, ActivityBar의 count',
  original: 'VS Code의 Source Control 개수와 File Decoration',
  actions: [
    { label: '에이전트가 여러 파일 고치기', run: (demo) => void agentWork(demo) },
    { label: 'README 고치기', run: (demo) => void edit(demo, 'README.md') },
    { label: '새 파일', run: (demo) => void demo.files.writeFile(`기획/새 문서 ${Date.now() % 1000}.md`, '# 새 문서\n') },
    { label: '지금을 기준으로 삼기', run: (demo) => void demo.accept() },
  ],
  checks: [
    {
      title: '고친 파일',
      steps: '파일 하나를 고친 뒤 이름 색, 글자 M, 위 폴더의 점, 개수를 봅니다.',
      async run(t) {
        await ready(t);
        await t.code('기획/회의록.md 고치기', () => edit(t.demo, '기획/회의록.md'));
        await see(t, '기획/회의록.md', '노랑 M');
        await see(t, '기획', '노랑 점');
        await see(t, '개발', '표시 없음');
        await total(t, '1');
      },
    },
    {
      title: '새 파일만 있는 폴더',
      steps: '새 폴더에 새 파일을 만들면 폴더까지 초록이고, 고친 파일이 섞이면 노랑이 됩니다.',
      async run(t) {
        await ready(t);
        await t.code('자료/메모/하나.md 만들기', () => t.demo.files.writeFile('자료/메모/하나.md', '# 하나\n'));
        await see(t, '자료', '초록 점');
        await t.code('개발/새 글.md 만들기', () => t.demo.files.writeFile('개발/새 글.md', '# 새 글\n'));
        await see(t, '개발/새 글.md', '초록 A');
        await see(t, '개발', '초록 점');
        await t.code('개발/구조.md 고치기', () => edit(t.demo, '개발/구조.md'));
        await see(t, '개발', '노랑 점');
        await total(t, '3');
      },
    },
    {
      title: '접힌 폴더',
      steps: '폴더를 접어도 점은 남아 안에 바뀐 것이 있음을 알립니다.',
      async run(t) {
        await ready(t);
        await t.code('기획/회의록.md 고치기', () => edit(t.demo, '기획/회의록.md'));
        await see(t, '기획/회의록.md', '노랑 M');
        await t.act('「기획」 폴더 접기', () => row(t, '기획'), (el) => el.click());
        await see(t, '기획/회의록.md', '(줄이 없음)');
        await see(t, '기획', '노랑 점');
        await t.expect('점의 설명: 안에 표시된 항목 1개', () => row(t, '기획')?.getAttribute('aria-description') ?? '', (value) => value === '안에 표시된 항목 1개');
      },
    },
    {
      title: '지운 파일',
      steps: '파일을 지우면 줄은 사라지지만 위 폴더의 점과 개수로 남습니다.',
      async run(t) {
        await ready(t);
        await t.code('기획/옛 계획.md 지우기', () => t.demo.files.moveToTrash('기획/옛 계획.md'));
        await see(t, '기획/옛 계획.md', '(줄이 없음)');
        await see(t, '기획', '빨강 점');
        await total(t, '1');
      },
    },
    {
      title: '이름을 바꾸며 고친 파일',
      steps: '이름을 바꾸고 내용도 고칩니다. 삭제와 추가 둘이 아니라 이름 변경 하나로 보입니다.',
      async run(t) {
        await ready(t);
        await t.code('개발/구조.md를 개발/앱 구조.md로 바꾸고 고치기', async () => {
          await t.demo.files.rename('개발/구조.md', '개발/앱 구조.md');
          await edit(t.demo, '개발/앱 구조.md');
        });
        await see(t, '개발/앱 구조.md', '파랑 R');
        await t.expect('설명에 옛 이름이 있다', () => row(t, '개발/앱 구조.md')?.getAttribute('aria-description') ?? '', (value) => value === '이름 변경: 개발/구조.md');
        await total(t, '1');
      },
    },
    {
      title: '원래대로 되돌린 파일',
      steps: '고친 파일을 처음 내용으로 되돌리면 표시가 사라집니다.',
      async run(t) {
        await ready(t);
        await t.code('README.md 고치기', () => edit(t.demo, 'README.md'));
        await see(t, 'README.md', '노랑 M');
        await t.code('README.md를 처음 내용으로 쓰기', () => t.demo.files.writeFile('README.md', workspaceBefore['README.md'] as string));
        await see(t, 'README.md', '표시 없음');
        await total(t, '0');
      },
    },
    {
      title: '기준 옮기기',
      steps: '여러 파일이 바뀐 뒤 지금 모습을 기준으로 삼으면 표시가 모두 사라지고, 그 뒤에 고친 것만 보입니다.',
      async run(t) {
        await ready(t);
        await t.code('에이전트처럼 여러 파일 고치기', () => agentWork(t.demo));
        await total(t, '9');
        await t.code('지금 모습을 기준으로 삼기', () => t.demo.accept());
        await total(t, '0');
        await t.code('README.md 고치기', () => edit(t.demo, 'README.md'));
        await see(t, 'README.md', '노랑 M');
        await total(t, '1');
      },
    },
    {
      title: '바뀐 파일만 다시 읽기',
      steps: '파일 하나를 고친 뒤 디스크에서 다시 읽은 파일이 그것뿐인지 봅니다.',
      async run(t) {
        await ready(t);
        await t.code('지금까지 읽은 기록을 비우고 README.md 고치기', async () => {
          t.demo.read.length = 0;
          await edit(t.demo, 'README.md');
        });
        await see(t, 'README.md', '노랑 M');
        await t.expect('다시 읽은 파일: README.md', () => [...new Set(t.demo.read)].join(', '), (value) => value === 'README.md');
      },
    },
    {
      title: '바뀐 내용 열기',
      steps: '활동 막대의 「변경 사항」을 누르면 같은 파일들이 검토 화면에 열립니다.',
      async run(t) {
        await ready(t);
        await t.code('기획/회의록.md 고치기', () => edit(t.demo, '기획/회의록.md'));
        await total(t, '1');
        await t.click('변경 사항 (1)');
        await t.expect('검토 화면에 회의록이 보인다', () => t.text('.vc-app-main'), (value) => value.includes('회의록') && value.includes('덧붙인 줄입니다'));
      },
    },
  ],
});
