import './explorer.css';
import { blockNoteMediaKind } from 'editor-blocknote/light';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import type { TreeEdgeMark, TreeMark, TreeStore } from 'navigator';
import { createFileTreeProvider } from 'navigator/files';
import { TreeView, type TreeMenuEntry } from 'navigator/react';
import { type DragEvent, useCallback, useEffect, useMemo, useRef } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { getAction } from '../../../../platform/actions/common/actions';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { APP_FLOW, ITelemetryService, WORKSPACE_FLOW, type TelemetryFlows } from '../../../../platform/telemetry/common/telemetry';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { editorRegistry, formatRegistry } from '../../../../editor/common/editorRegistry';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { IDecorationsService } from '../../../services/decorations/common/decorations';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { IFileService } from '../../../services/files/common/fileService';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { markInline } from '../../../../editor/browser/documentDrops';
import { CopyFilePath, DuplicateFile, EXPLORER_VIEW, FILES_DRAG_TYPE, FollowActiveSetting, ImportAsMarkdown, MoveFiles, NewDocument, NewFolder, NewOutline, SORTS, SortSetting, TrashFiles, type SortOrder } from '../common/explorer';
import { canConvert } from '../common/fileConversion';
import { getExplorerActions } from '../common/explorerExtensions';
import { IExplorerService } from './explorerService';
import { IFileImporter } from './fileImporter';

const canOpen = (uri: string) => editorRegistry.forUri(uri) !== undefined || formatRegistry.forUri(uri) !== undefined;

/** 목록은 파일을 다루는 서비스의 모양을 모르므로 여기서 맞춘다 */
function createProvider(files: IFileService, flows: TelemetryFlows, sort: SortOrder) {
  /** 맨 위 목록이 보이면 앱 켜기와 폴더 바꾸기가 끝난 것이다 */
  const listed = () => [APP_FLOW, WORKSPACE_FLOW].forEach((flow) => flows.finish(flow));
  const names = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' }).compare;
  const key = sort.startsWith('modified') ? 'modifiedAt' : 'createdAt';
  let times: ReadonlyMap<string, { modifiedAt: number; createdAt: number }> = new Map();
  const compare = (a: { path: string; name: string }, b: { path: string; name: string }) =>
    (sort.endsWith('Down') ? -1 : 1) * (sort.startsWith('name') ? names(a.name, b.name) : (times.get(a.path)?.[key] ?? 0) - (times.get(b.path)?.[key] ?? 0));
  return createFileTreeProvider({
    listDir: async (folder = '') => {
      const [entries, found] = await Promise.all([files.list(folder), sort.startsWith('name') ? null : files.times(folder)]);
      if (found) times = new Map([...times, ...found]);
      if (folder === '') listed();
      return entries.map((entry) => ({ path: entry.uri, name: baseName(entry.uri), kind: entry.kind }));
    },
    readFile: (path) => files.read(path),
    rename: (from, to) => files.move(from, to),
    renameAll: async (moves) => void (await files.moveAll(moves)),
    watch: (_, listener) => {
      const subscription = files.onDidChange((changes) => {
        // 글만 바뀐 파일은 이름 차례의 목록을 바꾸지 않는다. 시각 차례일 때만 다시 읽는다
        const moved = sort.startsWith('name') ? changes.filter(({ kind }) => kind !== 'changed') : changes;
        if (moved.length > 0) listener(moved.map(({ uri, oldUri }) => ({ path: uri, ...(oldUri !== null && { oldPath: oldUri }) })));
      });
      return () => subscription.dispose();
    },
  }, { compare });
}

export function ExplorerView() {
  const { current } = useObservable(useService(IWorkspaceService).state);
  const restored = useObservable(useService(ILayoutService).restored);
  const sort = useObservable(useService(ISettingsService).observe(SortSetting));
  if (!current || !restored) return null;
  return <Explorer key={`${current.id}:${sort}`} name={current.name} sort={sort} />;
}

function Explorer({ name, sort }: { name: string; sort: SortOrder }) {
  const active = useObservable(useService(IEditorService).active)?.uri ?? null;
  const settings = useService(ISettingsService);
  const follows = useObservable(settings.observe(FollowActiveSetting));
  const importer = useService(IFileImporter);
  const commands = useService(ICommandService);
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const files = useService(IFileService);
  const layout = useService(ILayoutService);
  const explorer = useService(IExplorerService);
  const decorations = useObservable(useService(IDecorationsService).decorations);
  /** 폴더 점 계산에는 색(tone)이 있는 표시만 넘긴다. 에이전트 표시는 왼쪽 가장자리 선으로 따로 그린다 */
  const toneMarks = useMemo(() => {
    const map = new Map<string, TreeMark>();
    for (const [uri, { tone, letter, label }] of decorations) {
      if (tone !== undefined) map.set(uri, { tone, letter, label: label ?? '' });
    }
    return map;
  }, [decorations]);
  const edgeMarks = useMemo(() => {
    const map = new Map<string, TreeEdgeMark>();
    for (const [uri, { agent, agentInherit, agentLabel }] of decorations) {
      if (agent !== undefined) {
        map.set(uri, {
          tone: 'agent',
          variant: agent === 'partial' ? 'partial' : 'full',
          inherit: agentInherit,
          pulse: agent === 'active',
          label: agentLabel ?? (agent === 'partial' ? '하위 일부 선택됨' : '에이전트가 보는 중'),
        });
      }
    }
    return map;
  }, [decorations]);
  const { flows } = useService(ITelemetryService);
  const provider = useMemo(() => createProvider(files, flows, sort), [files, flows, sort]);
  const attach = useCallback((tree: TreeStore | null) => explorer.attach(tree), [explorer]);
  const selected = useRef<readonly { id: string; isFolder: boolean }[]>([]);
  const expanded = layout.viewState(EXPLORER_VIEW);

  useEffect(() => {
    if (follows && active !== null) void explorer.reveal(active, { quietly: true });
  }, [follows, active, explorer]);
  const foreignDrop = useMemo(() => ({ accepts: (data: DataTransfer) => data.types.includes('Files'), onDrop: (data: DataTransfer, folder: string | null) => void importer.importInto(folder ?? '', data) }), [importer]);

  /** 요금제에 없는 일은 눌러 보기 전에 알 수 있게 한다 */
  const labelOf = (id: string, label: string) => {
    const feature = getAction(id)?.feature;
    return feature === undefined || entitlements.has(feature) ? label : `${label} · 요금제에 없음`;
  };
  const menu = (items: readonly { id: string; isFolder: boolean }[]): TreeMenuEntry[] => {
    const [first] = items;
    const uris = items.map((item) => item.id);
    const folder = first?.isFolder ? first.id : first ? first.id.split('/').slice(0, -1).join('/') : '';
    const open = (beside: boolean) => commands.run(OpenDocument, { target: { uri: first!.id, sourceId: null, anchor: null }, beside });
    const extra = first ? getExplorerActions().filter((action) => action.when?.(items) ?? true) : [];
    return [
      ...(first && !first.isFolder && items.length === 1
        ? ([
            { id: 'open', label: '열기', onSelect: () => open(false) },
            { id: 'beside', label: '옆에 열기', onSelect: () => open(true) },
            ...(canConvert(first.id) ? [{ id: 'importAsMarkdown', label: labelOf(ImportAsMarkdown.id, '문서로 변환해 가져오기'), onSelect: () => commands.run(ImportAsMarkdown, { uri: first.id }) }] : []),
            'separator',
          ] satisfies TreeMenuEntry[])
        : []),
      { id: 'document', label: '새 문서', onSelect: () => commands.run(NewDocument, { folder }) },
      { id: 'outline', label: '새 아웃라인', onSelect: () => commands.run(NewOutline, { folder }) },
      { id: 'folder', label: '새 폴더', onSelect: () => commands.run(NewFolder, { folder }) },
      ...(extra.length > 0 ? (['separator', ...extra.map((action) => ({ id: action.id, label: labelOf(action.id, action.label), onSelect: () => commands.runById(action.id, action.input(items)) }))] satisfies TreeMenuEntry[]) : []),
      ...(first
        ? ([
            'separator',
            ...(items.length === 1 && !first.isFolder ? [{ id: 'duplicate', label: '사본 만들기', onSelect: () => commands.run(DuplicateFile, { uri: first.id }) }] : []),
            { id: 'move', label: '다른 폴더로 옮기기…', onSelect: () => commands.run(MoveFiles, { uris }) },
            ...(items.length === 1 ? [{ id: 'path', label: '경로 복사', onSelect: () => commands.run(CopyFilePath, { uri: first.id }) }] : []),
            ...(items.length === 1 ? [{ id: 'rename', label: '이름 바꾸기', shortcut: 'F2', onSelect: () => void explorer.reveal(first.id, { rename: true }) }] : []),
            { id: 'trash', label: '휴지통으로', danger: true, onSelect: () => commands.run(TrashFiles, { uris }) },
          ] satisfies TreeMenuEntry[])
        : []),
    ];
  };

  /** 목록 밖에 놓아도 무엇인지 알 수 있게 한다. 끈 것이 고른 것에 들었으면 고른 것 모두 */
  const dragOut = (event: DragEvent<HTMLElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>('[data-tree-id]')?.dataset['treeId'];
    if (id === undefined) return;
    const picked = selected.current.some((item) => item.id === id) ? selected.current : [{ id, isFolder: (event.target as HTMLElement).closest('[aria-expanded]') !== null }];
    event.dataTransfer.setData(FILES_DRAG_TYPE, JSON.stringify(picked.map((item) => ({ id: item.id, isFolder: item.isFolder }))));
    // BlockNote 지원 미디어는 블록으로, 나머지는 글자 사이 백링크로 들어간다
    if (picked.every((item) => item.isFolder || blockNoteMediaKind(item.id) === null)) markInline(event.dataTransfer);
    event.dataTransfer.effectAllowed = 'all';
  };

  return (
    <div className="app-explorer">
      <header>
        <span className="app-workspace-name" title={name}>{name}</span>
        <Button variant="ghost" size="icon" aria-label="새 문서" title="새 문서" onClick={() => commands.run(NewDocument)}><Icon name="file-plus" /></Button>
        <Button variant="ghost" size="icon" aria-label="새 폴더" title="새 폴더" onClick={() => commands.run(NewFolder)}><Icon name="folder-plus" /></Button>
        <Menu.Root>
          <Menu.Trigger render={<Button variant="ghost" size="icon" aria-label="목록 보기 방식" title="목록 보기 방식" />}><Icon name="more" /></Menu.Trigger>
          <Menu.Portal><Menu.Positioner align="end"><Menu.Popup>
            {Object.entries(SORTS).map(([id, label]) => <Menu.Item key={id} role="menuitemradio" aria-checked={id === sort} onClick={() => settings.set(SortSetting, id as SortOrder)}>{label}{id === sort && <Icon name="check" size={13} />}</Menu.Item>)}
            <Menu.Separator />
            <Menu.Item onClick={() => void explorer.expandAll()}>모두 펴기</Menu.Item>
            <Menu.Item onClick={() => void explorer.collapseAll()}>모두 접기</Menu.Item>
            <Menu.Separator />
            <Menu.Item role="menuitemcheckbox" aria-checked={follows} onClick={() => settings.set(FollowActiveSetting, !follows)}>{FollowActiveSetting.title}{follows && <Icon name="check" size={13} />}</Menu.Item>
          </Menu.Popup></Menu.Positioner></Menu.Portal>
        </Menu.Root>
      </header>
      <div className="app-explorer-tree" onDragStart={dragOut}>
        <TreeView
          ref={attach}
          provider={provider}
          currentId={active}
          foreignDrop={foreignDrop}
          renderLabel={(item) => (item.isFolder || canOpen(item.id) ? item.label : <span className="app-explorer-closed" title="이 앱에서 열 수 없는 형식">{item.label}</span>)}
          label="파일"
          marks={toneMarks}
          edgeMarks={edgeMarks}
          renderBadge={(item) => {
            const badge = decorations.get(item.id)?.badge;
            return badge ? <span className="app-count">{badge}</span> : null;
          }}
          initialExpanded={Array.isArray(expanded) ? (expanded as string[]) : []}
          onExpandedChange={(ids) => layout.setViewState(EXPLORER_VIEW, ids)}
          onSelect={(items) => {
            selected.current = items;
            explorer.select(items);
          }}
          onOpen={(item) => commands.run(OpenDocument, { target: { uri: item.id, sourceId: null, anchor: null } })}
          menu={menu}
          empty="아직 파일이 없습니다"
        />
      </div>
    </div>
  );
}
