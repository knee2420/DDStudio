import './explorer.css';
import { Button } from 'design-kit/core/inputs/button';
import type { TreeEdgeMark, TreeMark, TreeStore } from 'navigator';
import { createFileTreeProvider } from 'navigator/files';
import { TreeView, type TreeMenuEntry } from 'navigator/react';
import { type DragEvent, useCallback, useMemo, useRef } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { APP_FLOW, ITelemetryService, WORKSPACE_FLOW, type TelemetryFlows } from '../../../../platform/telemetry/common/telemetry';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { IDecorationsService } from '../../../services/decorations/common/decorations';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { IFileService } from '../../../services/files/common/fileService';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { EXPLORER_VIEW, FILES_DRAG_TYPE, NewDocument, NewFolder, NewOutline, TrashFiles } from '../common/explorer';
import { getExplorerActions } from '../common/explorerExtensions';
import { IExplorerService } from './explorerService';

/** 목록은 파일을 다루는 서비스의 모양을 모르므로 여기서 맞춘다 */
function createProvider(files: IFileService, flows: TelemetryFlows) {
  /** 맨 위 목록이 보이면 앱 켜기와 폴더 바꾸기가 끝난 것이다 */
  const listed = () => [APP_FLOW, WORKSPACE_FLOW].forEach((flow) => flows.finish(flow));
  return createFileTreeProvider({
    listDir: async (folder = '') => {
      const entries = await files.list(folder);
      if (folder === '') listed();
      return entries.map((entry) => ({ path: entry.uri, name: baseName(entry.uri), kind: entry.kind }));
    },
    readFile: (path) => files.read(path),
    rename: (from, to) => files.move(from, to),
    watch: (_, listener) => {
      const subscription = files.onDidChange((changes) => listener(changes.map(({ uri, oldUri }) => ({ path: uri, ...(oldUri !== null && { oldPath: oldUri }) }))));
      return () => subscription.dispose();
    },
  });
}

export function ExplorerView() {
  const { current } = useObservable(useService(IWorkspaceService).state);
  const restored = useObservable(useService(ILayoutService).restored);
  if (!current || !restored) return null;
  return <Explorer key={current.id} name={current.name} />;
}

function Explorer({ name }: { name: string }) {
  const commands = useService(ICommandService);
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
  const provider = useMemo(() => createProvider(files, flows), [files, flows]);
  const attach = useCallback((tree: TreeStore | null) => explorer.attach(tree), [explorer]);
  const selected = useRef<readonly { id: string; isFolder: boolean }[]>([]);
  const expanded = layout.viewState(EXPLORER_VIEW);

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
            'separator',
          ] satisfies TreeMenuEntry[])
        : []),
      { id: 'document', label: '새 문서', onSelect: () => commands.run(NewDocument, { folder }) },
      { id: 'outline', label: '새 아웃라인', onSelect: () => commands.run(NewOutline, { folder }) },
      { id: 'folder', label: '새 폴더', onSelect: () => commands.run(NewFolder, { folder }) },
      ...(extra.length > 0 ? (['separator', ...extra.map((action) => ({ id: action.id, label: action.label, onSelect: () => commands.runById(action.id, action.input(items)) }))] satisfies TreeMenuEntry[]) : []),
      ...(first
        ? ([
            'separator',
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
    event.dataTransfer.effectAllowed = 'all';
  };

  return (
    <div className="app-explorer">
      <header>
        <span className="app-workspace-name" title={name}>{name}</span>
        <Button variant="ghost" size="icon" aria-label="새 문서" title="새 문서" onClick={() => commands.run(NewDocument)}><Icon name="file-plus" /></Button>
        <Button variant="ghost" size="icon" aria-label="새 폴더" title="새 폴더" onClick={() => commands.run(NewFolder)}><Icon name="folder-plus" /></Button>
      </header>
      <div className="app-explorer-tree" onDragStart={dragOut}>
        <TreeView
          ref={attach}
          provider={provider}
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
