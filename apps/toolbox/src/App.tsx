import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { OutlineEditor } from 'editor-outline/react';
import type { LibraryPort } from 'editor-sequence';
import { SequenceEditor } from 'editor-sequence/react';
import { ArrowLeft, FilePlus, FileText, Folder, FolderInput, FolderOpen, FolderPlus, ListTree, Workflow } from 'lucide-react';
import type { TreeItem, TreeStore } from 'navigator';
import { TreeView, type TreeMenuEntry } from 'navigator/react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { files } from './files';
import { createLibrary, type Library } from './library';
import { createReviewPort } from './review';
import type { Side } from './merge';
import { openFile, type FileState, type OpenFile } from './openFile';
import { createFolder, createSequenceFile, createSequenceTree, duplicateFile, isSequence, parentOf, titleOf } from './tree';

const LAST = 'toolbox.last';

/** 부르기를 따라온 길의 한 곳. 돌아가면 rowId의 줄을 보인다 */
interface Stop {
  path: string;
  rowId?: string;
}
const EXPANDED = 'toolbox.expanded';
const readExpanded = () => JSON.parse(localStorage.getItem(EXPANDED) ?? '[]') as string[];
const nameOf = (folder: string) => folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder;
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function App() {
  const [file, setFile] = useState<OpenFile | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** 다른 곳에서 고친 것과 합쳤다고 알리는 말 */
  const [notice, setNotice] = useState<string | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  /** 트리에 보이는 폴더의 전체 경로 */
  const [root, setRoot] = useState('');
  const [picking, setPicking] = useState(false);
  const [library, setLibrary] = useState<Library | null>(null);
  /** 부르기를 따라 여기까지 온 길. 트리에서 열면 비운다 */
  const [trail, setTrail] = useState<Stop[]>([]);
  const [reveal, setReveal] = useState<string>();
  const current = useRef<OpenFile | null>(null);
  const shelf = useRef<Library>(null);
  /** 가장 마지막에 누른 것만 연다 */
  const asked = useRef(0);
  const tree = useRef<TreeStore>(null);

  const show = useCallback((next: OpenFile | null) => {
    setNotice(null);
    current.current?.dispose();
    current.current = next;
    setFile(next);
    setPath(next?.getPath() ?? null);
    if (next) localStorage.setItem(LAST, next.getPath());
    else localStorage.removeItem(LAST);
  }, []);

  const open = useCallback(
    async (target: string, rowId?: string, way: Stop[] = []) => {
      const turn = (asked.current += 1);
      if (current.current?.getPath() === target) return;
      setProblem(null);
      try {
        if (!target.endsWith('.outline')) throw new Error(`${titleOf(target)} : 아웃라인 파일만 열 수 있습니다.`);
        if (current.current && !(await current.current.flush())) throw new Error('지금 파일을 저장하지 못해 다른 파일을 열지 않았습니다.');
        await shelf.current?.ready;
        const next = await openFile(
          files,
          target,
          (kept) => setNotice(`다른 곳에서 고친 것과 합쳤습니다.${kept.length > 0 ? ` 한쪽에서 지웠지만 다른 쪽에서 고쳐서 남긴 줄 : ${kept.join(', ')}` : ''}`),
          () => shelf.current?.getFiles() ?? [],
        );
        if (turn === asked.current) {
          setReveal(rowId);
          setTrail(way);
          show(next);
        }
        else next.dispose();
      } catch (error) {
        if (turn === asked.current) setProblem(messageOf(error));
      }
    },
    [show],
  );

  const provider = useMemo(
    () =>
      createSequenceTree(files, (map) => {
        setTrail((stops) => stops.map((stop) => ({ ...stop, path: map(stop.path) })));
        const opened = current.current;
        if (!opened) return;
        opened.setPath(map(opened.getPath()));
        setPath(opened.getPath());
        localStorage.setItem(LAST, opened.getPath());
      }),
    [],
  );

  useEffect(() => {
    const made = createLibrary(files, (error) => setProblem(`다른 그림을 읽지 못했습니다. ${messageOf(error)}`));
    shelf.current = made;
    setLibrary(made);
    const last = localStorage.getItem(LAST);
    if (last) void open(last);
    const loadNames = () => files.specNames().then(setNames, (error: unknown) => setProblem(`스펙의 이름을 읽지 못했습니다. ${messageOf(error)}`));
    void loadNames();
    files.folder().then(setRoot, (error: unknown) => setProblem(messageOf(error)));
    window.addEventListener('focus', loadNames);
    const stop = files.watch(null, (events) => {
      const opened = current.current;
      if (opened && events.some((event) => event.path === opened.getPath() || event.oldPath === opened.getPath())) void opened.checkDisk();
    });
    const leave = (event: BeforeUnloadEvent) => {
      if (!current.current || current.current.getState().kind === 'saved') return;
      void current.current.flush();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => {
      made.dispose();
      stop();
      window.removeEventListener('focus', loadNames);
      window.removeEventListener('beforeunload', leave);
    };
  }, [open]);

  const attempt = async (work: () => Promise<void>) => {
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  const chooseFolder = () =>
    attempt(async () => {
      setPicking(true);
      try {
        const picked = await files.pickFolder();
        if (!picked || picked.replaceAll('\\', '/') === root.replaceAll('\\', '/')) return;
        // 창이 떠 있는 동안 고친 것까지 옛 폴더에 저장한 뒤에 옮긴다
        if (current.current && !(await current.current.flush())) throw new Error('지금 파일을 저장하지 못해 폴더를 바꾸지 않았습니다.');
        // 서버가 화면을 새로 고치기 전에 지워야 옛 파일을 다시 찾지 않는다
        localStorage.removeItem(LAST);
        localStorage.removeItem(EXPANDED);
        await files.useFolder(picked);
        location.reload();
      } finally {
        setPicking(false);
      }
    });
  /** 만든 것을 트리에서 찾아 바로 이름을 쓰게 한다 */
  const name = async (made: string) => {
    tree.current?.refresh();
    await tree.current?.reveal(made);
    tree.current?.startRename(made);
  };
  const addSequence = (where: string) =>
    attempt(async () => {
      const made = await createSequenceFile(files, where);
      await open(made);
      await name(made);
    });
  const addFolder = (where: string) => attempt(async () => name(await createFolder(files, where)));
  const trash = (items: readonly TreeItem[]) =>
    attempt(async () => {
      for (const { id } of items) {
        const opened = current.current;
        const inside = opened && (opened.getPath() === id || opened.getPath().startsWith(`${id}/`));
        // 쓰던 글까지 휴지통에 들어가게 먼저 저장한다
        if (inside) await opened.flush();
        await files.trash(id);
        if (inside) show(null);
      }
    });

  /** 부르기에서 원문으로, 원문에서 부르는 곳으로 */
  const follow = (from: string): LibraryPort['open'] => (id, at) => {
    const target = library?.pathOf(id);
    if (target) void open(target, at?.rowId, [...trail, { path: from, rowId: at?.from }]);
  };
  const back = trail.at(-1);

  const menu = (items: readonly TreeItem[]): TreeMenuEntry[] => {
    const [item] = items;
    const where = !item ? '' : item.isFolder ? item.id : parentOf(item.id);
    const make: TreeMenuEntry[] = [
      { id: 'sequence', label: '새 시나리오', onSelect: () => void addSequence(where) },
      { id: 'folder', label: '새 폴더', onSelect: () => void addFolder(where) },
    ];
    if (!item) return make;
    return [
      ...(items.length === 1 ? [...make, 'separator' as const] : []),
      ...(items.length === 1 ? [{ id: 'rename', label: '이름 바꾸기', shortcut: 'F2', onSelect: () => tree.current?.startRename(item.id) }] : []),
      ...(items.length === 1 && !item.isFolder
        ? [{ id: 'copy', label: '복제', onSelect: () => void attempt(async () => name(await duplicateFile(files, item.id))) }]
        : []),
      { id: 'trash', label: '휴지통으로', danger: true, onSelect: () => void trash(items) },
    ];
  };

  return (
    <div className="tb" data-dd-kit>
      <aside className="tb-side">
        <header>
          <strong title={root}>{nameOf(root)}</strong>
          <Button size="icon" variant="ghost" aria-label="저장 폴더 고르기" title="저장 폴더 고르기" disabled={picking} onClick={() => void chooseFolder()}>
            <FolderInput size={15} />
          </Button>
          <Button size="icon" variant="ghost" aria-label="새 시나리오" title="새 시나리오" onClick={() => void addSequence(folder)}>
            <FilePlus size={15} />
          </Button>
          <Button size="icon" variant="ghost" aria-label="새 폴더" title="새 폴더" onClick={() => void addFolder(folder)}>
            <FolderPlus size={15} />
          </Button>
        </header>
        <TreeView
          ref={tree}
          provider={provider}
          label="폴더와 파일"
          initialExpanded={readExpanded()}
          onExpandedChange={(ids) => localStorage.setItem(EXPANDED, JSON.stringify(ids))}
          onSelect={(items) => setFolder(items[0] ? (items[0].isFolder ? items[0].id : parentOf(items[0].id)) : '')}
          onOpen={(item) => void open(item.id)}
          menu={menu}
          renderIcon={(item, expanded) => {
            const Icon = item.isFolder ? (expanded ? FolderOpen : Folder) : isSequence(item.id) ? Workflow : FileText;
            return <Icon size={14} />;
          }}
          empty="아직 파일이 없습니다. 위의 단추로 새 시나리오를 만드세요."
        />
      </aside>
      <main className="tb-main">
        {problem && (
          <p className="tb-problem" role="alert">
            {problem}
            <Button size="xs" variant="ghost" onClick={() => setProblem(null)}>
              닫기
            </Button>
          </p>
        )}
        {notice && (
          <p className="tb-problem" data-kind="notice" role="status">
            {notice}
            <Button size="xs" variant="ghost" onClick={() => setNotice(null)}>
              닫기
            </Button>
          </p>
        )}
        {file && path ? (
          <Opened
            key={path}
            file={file}
            path={path}
            names={names}
            library={library}
            reveal={reveal}
            onFollow={follow(path)}
            back={back && { title: titleOf(back.path), run: () => void open(back.path, back.rowId, trail.slice(0, -1)) }}
          />
        ) : <p className="tb-empty">왼쪽에서 파일을 고르거나 새 시나리오를 만드세요.</p>}
      </main>
    </div>
  );
}

const STATE_TEXT: Record<FileState['kind'], string> = { saved: '저장됨', changed: '저장 중…', conflict: '저장 멈춤', failed: '저장 안 됨' };

interface OpenedProps {
  file: OpenFile;
  path: string;
  names: string[];
  library: Library | null;
  reveal?: string;
  onFollow: LibraryPort['open'];
  /** 부르기를 따라왔으면 돌아갈 곳 */
  back?: { title: string; run: () => void };
}

function Opened({ file, path, names, library, reveal, onFollow, back }: OpenedProps) {
  const state = useSyncExternalStore(file.subscribe, file.getState);
  const review = useMemo(() => createReviewPort(file.model.getDocument().id), [file]);
  const links = library ? { own: file.model.getDocument().id, getFiles: library.getFiles, subscribe: library.subscribe, open: onFollow } : undefined;
  const [asOutline, setAsOutline] = useState(!isSequence(path));
  return (
    <>
      <header className="tb-head">
        {back && (
          <Button size="sm" variant="ghost" title={`${back.title}(으)로 돌아가기`} onClick={back.run}>
            <ArrowLeft size={14} /> 돌아가기
          </Button>
        )}
        <h1>{titleOf(path)}</h1>
        <span data-testid="state" data-state={state.kind}>
          {STATE_TEXT[state.kind]}
        </span>
        {isSequence(path) && (
          <Button size="sm" variant="outline" onClick={() => setAsOutline(!asOutline)}>
            {asOutline ? <Workflow size={14} /> : <ListTree size={14} />}
            {asOutline ? '그림으로' : '아웃라인으로'}
          </Button>
        )}
      </header>
      {state.kind === 'conflict' && <Clashes clashes={state.clashes} onResolve={file.resolve} />}
      {state.kind === 'failed' && (
        <p className="tb-problem" role="alert">
          {state.message}
          <Button size="xs" onClick={() => void file.flush()}>
            다시 저장
          </Button>
        </p>
      )}
      <div className="tb-editor">
        {asOutline ? <OutlineEditor model={file.model} store={file.store} title={titleOf(path)} onTitleChange={() => {}} /> : <SequenceEditor port={file.port} review={review} names={names} library={links} reveal={reveal} />}
      </div>
    </>
  );
}

/** 양쪽에서 같은 곳을 다르게 고쳤을 때, 그곳만 묻는다 */
function Clashes({ clashes, onResolve }: { clashes: Extract<FileState, { kind: 'conflict' }>['clashes']; onResolve: OpenFile['resolve'] }) {
  const [sides, setSides] = useState<ReadonlyMap<string, Side>>(new Map());
  const choose = (chosen: Iterable<[string, Side]>) => setSides((before) => new Map([...before, ...chosen]));
  const left = clashes.filter(({ id }) => !sides.has(id)).length;
  return (
    <section className="tb-clashes" role="alert" aria-label="겹친 곳">
      <header>
        <strong>다른 곳에서도 같은 곳을 고쳤습니다. 어느 쪽을 남길까요?</strong>
        <Button size="xs" variant="ghost" onClick={() => choose(clashes.map(({ id }) => [id, 'mine']))}>
          모두 내 것
        </Button>
        <Button size="xs" variant="ghost" onClick={() => choose(clashes.map(({ id }) => [id, 'theirs']))}>
          모두 저쪽 것
        </Button>
      </header>
      <p>나머지는 저절로 합칩니다. 정할 때까지는 저장하지 않습니다.</p>
      {clashes.map((clash) => (
        <div key={clash.id} role="group" aria-label={clash.where ?? clash.mine}>
          <span>{clash.where ? `${clash.where} (${clash.field})` : clash.field}</span>
          {(['mine', 'theirs'] as const).map((side) => (
            <Pressable key={side} aria-pressed={sides.get(clash.id) === side} onClick={() => choose([[clash.id, side]])}>
              <small>{side === 'mine' ? '내 것' : '저쪽 것'}</small>
              {clash[side] || '(비움)'}
            </Pressable>
          ))}
        </div>
      ))}
      <Button size="sm" disabled={left > 0} onClick={() => void onResolve(new Map(clashes.map((clash) => [clash.id, { side: sides.get(clash.id)!, clash }])))}>
        {left > 0 ? `${left}곳 남음` : '이대로 합치기'}
      </Button>
    </section>
  );
}
