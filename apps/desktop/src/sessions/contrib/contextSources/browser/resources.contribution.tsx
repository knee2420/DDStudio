import { ContextItem, type Uri } from 'contracts';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Input } from 'design-kit/core/inputs/input';
import { Menu } from 'design-kit/core/overlays/menu';
import { rankItems } from 'navigator';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { registerContextSource } from '../../../browser/contextSources';
import { useWorkspacePathIndex } from '../../../browser/workspacePaths';
import { countCoveredFiles, type WorkspacePathIndex } from '../../../common/workspacePathOrder';
import { createContextItem, isSameTarget, ROLES } from '../../../services/contextSources/common/contextSources';
import {
  buildSelectionLookup,
  getDirectorySelection,
  getExtraSelectedItems,
  isFileSelected,
  toggleDirectorySelection,
  toggleFileSelection,
  type SelectionLookup,
} from '../common/resourceSelection';
import { ChoiceList, type Choices } from './choices';

const Reach = z.preprocess((value) => (value === 'picked' ? 'off' : value), z.enum(['all', 'off']));
const Resources = z.object({ reach: Reach, items: z.array(ContextItem) });
type Resources = z.infer<typeof Resources>;
const REACH: Choices<Resources['reach']> = {
  all: { label: '작업 폴더 전체', detail: '고른 것부터 보고, 모자라면 나머지에서 찾습니다' },
  off: { label: '리소스 안 봄', detail: '작업 폴더와 리소스를 보지 않습니다. 알린 탭과 붙인 자료만 봅니다' },
};
const SEARCH_LIMIT = 50;

/** 같은 것을 또 고르면 새것으로 바꾼다 */
const withItem = (items: readonly ContextItem[], item: ContextItem): ContextItem[] => [...items.filter(({ target }) => !isSameTarget(target, item.target)), item];

function RoleMenu({ item, onSelect }: { item: ContextItem; onSelect: (role: ContextItem['role']) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger render={<button type="button" className="app-chip-role" aria-label={`${item.preview}의 쓰임`} title={ROLES[item.role].detail} />}>
        {ROLES[item.role].label}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" side="bottom">
          <Menu.Popup>
            {(Object.keys(ROLES) as ContextItem['role'][]).map((each) => (
              <Menu.Item key={each} title={ROLES[each].detail} onClick={() => onSelect(each)}>
                {each === item.role && '✓ '}
                {ROLES[each].label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

interface DirectoryNodeProps {
  readonly uri: Uri;
  readonly label: string;
  readonly detail?: string;
  readonly pathIndex: WorkspacePathIndex;
  readonly lookup: SelectionLookup;
  readonly expanded: ReadonlySet<Uri>;
  readonly onToggleExpand: (dirUri: Uri) => void;
  readonly onToggleDirectory: (dirUri: Uri, on: boolean) => void;
  readonly onToggleFile: (fileUri: Uri, on: boolean) => void;
  readonly onUpdateRole: (id: string, role: ContextItem['role']) => void;
}

function DirectoryNode({
  uri,
  label,
  detail,
  pathIndex,
  lookup,
  expanded,
  onToggleExpand,
  onToggleDirectory,
  onToggleFile,
  onUpdateRole,
}: DirectoryNodeProps) {
  const { checked, indeterminate, selectedCount, totalCount, folderItem, childFolders, directFiles } = getDirectorySelection(lookup, pathIndex, uri);
  const hasChildren = childFolders.length > 0 || directFiles.length > 0;
  const isExpanded = hasChildren && expanded.has(uri);
  const countText = indeterminate && totalCount > 0 ? `${selectedCount}/${totalCount}` : `${totalCount}개`;

  return (
    <li className="app-context-dir-item">
      <div className="app-context-dir-row">
        {hasChildren ? (
          <button
            type="button"
            className="app-context-toggle"
            aria-expanded={isExpanded}
            aria-label={`${label} ${isExpanded ? '접기' : '펼치기'}`}
            data-expanded={isExpanded || undefined}
            onClick={() => onToggleExpand(uri)}
          >
            <Icon name="chevron-right" size={12} />
          </button>
        ) : (
          <span className="app-context-toggle-spacer" aria-hidden />
        )}
        <Checkbox
          checked={checked}
          indeterminate={indeterminate}
          aria-label={label}
          onCheckedChange={(on) => onToggleDirectory(uri, on)}
        />
        <button type="button" className="app-context-dir-btn" title={uri} onClick={() => hasChildren && onToggleExpand(uri)}>
          <Icon name={isExpanded ? 'folder-open' : 'folder-closed'} size={13} />
          <span className="app-context-item-text">
            <span className="app-context-item-name">{label}</span>
            {detail && <small className="app-context-path">{detail}</small>}
          </span>
        </button>
        <span className="app-context-count">{countText}</span>
        {folderItem && <RoleMenu item={folderItem} onSelect={(role) => onUpdateRole(folderItem.id, role)} />}
      </div>
      {isExpanded && (
        <ul className="app-context-sublist" aria-label={`${label} 하위 항목`}>
          {childFolders.map((child) => {
            const childUri = child.id.replace(/\/$/, '');
            return (
              <DirectoryNode
                key={child.id}
                uri={childUri}
                label={baseName(childUri)}
                pathIndex={pathIndex}
                lookup={lookup}
                expanded={expanded}
                onToggleExpand={onToggleExpand}
                onToggleDirectory={onToggleDirectory}
                onToggleFile={onToggleFile}
                onUpdateRole={onUpdateRole}
              />
            );
          })}
          {directFiles.map((file) => {
            const fileChecked = isFileSelected(lookup, file.id);
            const fileItem = lookup.docItemByUri.get(file.id);
            return (
              <li key={file.id} className="app-context-file-row">
                <span className="app-context-toggle-spacer" aria-hidden />
                <label className="app-context-check-label" title={file.id}>
                  <Checkbox checked={fileChecked} onCheckedChange={(on) => onToggleFile(file.id, on)} />
                  <Icon name="file" size={12} />
                  <span className="app-context-item-name">{file.label}</span>
                </label>
                {fileItem && <RoleMenu item={fileItem} onSelect={(role) => onUpdateRole(fileItem.id, role)} />}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function ResourcesPanel({ value, onChange }: { value: Resources; onChange: (value: Resources) => void }) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<Uri>>(() => new Set());
  const outside = useObservable(useService(ISourcesService).outside);
  const pathIndex = useWorkspacePathIndex();

  const lookup = useMemo(() => buildSelectionLookup(value.items, pathIndex), [value.items, pathIndex]);

  const rootDirectories = useMemo(
    () =>
      pathIndex.rootFolders.map((folder) => {
        const uri = folder.id.replace(/\/$/, '');
        return { id: folder.id, uri, label: baseName(uri), detail: '' };
      }),
    [pathIndex.rootFolders],
  );

  const searchCandidates = useMemo(
    () =>
      pathIndex.folders.map((folder) => {
        const uri = folder.id.replace(/\/$/, '');
        return {
          id: folder.id,
          uri,
          label: baseName(uri),
          detail: folder.description,
          keywords: [uri],
        };
      }),
    [pathIndex.folders],
  );

  const trimmed = query.trim();
  const visibleDirectories = useMemo(
    () => (trimmed === '' ? rootDirectories : rankItems(trimmed, searchCandidates, SEARCH_LIMIT)),
    [trimmed, rootDirectories, searchCandidates],
  );

  const coveredCount = useMemo(
    () => (value.items.length === 0 ? 0 : countCoveredFiles(pathIndex, value.items)),
    [pathIndex, value.items],
  );

  const extraSelected = useMemo(() => getExtraSelectedItems(value.items, pathIndex), [value.items, pathIndex]);

  const sourceItemById = useMemo(() => {
    const map = new Map<string, ContextItem>();
    for (const item of value.items) {
      if (item.kind === 'source' && item.target.sourceId) map.set(item.target.sourceId, item);
    }
    return map;
  }, [value.items]);

  const toggleExpand = (dirUri: Uri) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(dirUri)) next.delete(dirUri);
      else next.add(dirUri);
      return next;
    });

  const handleToggleDirectory = (dirUri: Uri, on: boolean) => {
    onChange({ ...value, items: toggleDirectorySelection(value.items, pathIndex, dirUri, on) });
    if (on) {
      setExpanded((prev) => (prev.has(dirUri) ? prev : new Set([...prev, dirUri])));
    }
  };

  const handleToggleFile = (fileUri: Uri, on: boolean) =>
    onChange({ ...value, items: toggleFileSelection(value.items, pathIndex, fileUri, on) });

  const updateRole = (id: string, role: ContextItem['role']) =>
    onChange({ ...value, items: value.items.map((item) => (item.id === id ? { ...item, role, use: role === 'material' ? 'first' : null } : item)) });

  const toggleSource = (sourceId: string, title: string, on: boolean) => {
    const rest = value.items.filter((item) => !(item.kind === 'source' && item.target.sourceId === sourceId));
    onChange({
      ...value,
      items: on
        ? [...rest, createContextItem({ kind: 'source', role: 'material', target: { uri: null, sourceId, snapshotId: null, anchor: null, label: title } })]
        : rest,
    });
  };

  return (
    <>
      <ChoiceList label="볼 범위" choices={REACH} value={value.reach} onChange={(reach) => onChange({ ...value, reach })} />
      {value.reach === 'all' && (
        <>
          <Input
            size="sm"
            value={query}
            placeholder="우선 참고할 디렉토리 검색"
            aria-label="더할 리소스"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing || trimmed === '' || visibleDirectories.length === 0) return;
              const first = visibleDirectories[0]!;
              const state = getDirectorySelection(lookup, pathIndex, first.uri);
              handleToggleDirectory(first.uri, !state.checked);
            }}
          />
          <div className="app-context-section">
            <span>{trimmed === '' ? '디렉토리' : `검색 결과 ${visibleDirectories.length}개`}</span>
            <span className="app-context-count">
              {value.items.length > 0 ? `선택됨 · 파일 ${coveredCount}개` : `전체 파일 ${pathIndex.uris.length}개`}
            </span>
          </div>
          <div className="app-context-scroll">
            {visibleDirectories.length === 0 ? (
              <p className="app-context-empty">{trimmed === '' ? '디렉토리가 없습니다' : '맞는 디렉토리가 없습니다'}</p>
            ) : (
              <ul className="app-context-tree" aria-label={trimmed === '' ? '디렉토리 목록' : '찾은 리소스'}>
                {visibleDirectories.map((dir) => (
                  <DirectoryNode
                    key={dir.id}
                    uri={dir.uri}
                    label={dir.label}
                    detail={trimmed === '' ? undefined : dir.detail}
                    pathIndex={pathIndex}
                    lookup={lookup}
                    expanded={expanded}
                    onToggleExpand={toggleExpand}
                    onToggleDirectory={handleToggleDirectory}
                    onToggleFile={handleToggleFile}
                    onUpdateRole={updateRole}
                  />
                ))}
              </ul>
            )}
            {trimmed === '' && outside.length > 0 && (
              <>
                <div className="app-context-section app-context-subhead">
                  <span>폴더 밖 자료</span>
                  <span className="app-context-count">{outside.length}개</span>
                </div>
                <ul className="app-context-list" aria-label="폴더 밖 자료">
                  {outside.map(({ sourceId, title }) => {
                    const item = sourceItemById.get(sourceId);
                    return (
                      <li key={sourceId}>
                        <label title={title}>
                          <Checkbox checked={item !== undefined} onCheckedChange={(on) => toggleSource(sourceId, title, on)} />
                          <Icon name="library" size={12} />
                          <span>{title}</span>
                        </label>
                        {item && <RoleMenu item={item} onSelect={(role) => updateRole(item.id, role)} />}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {trimmed === '' && extraSelected.length > 0 && (
              <>
                <div className="app-context-section app-context-subhead">
                  <span>고정된 개별 항목</span>
                  <span className="app-context-count">{extraSelected.length}개</span>
                </div>
                <ul className="app-context-list" aria-label="고른 리소스">
                  {extraSelected.map((item) => (
                    <li key={item.id}>
                      <label title={item.target.uri ?? item.target.label}>
                        <Checkbox
                          checked
                          onCheckedChange={(on) => {
                            if (!on) onChange({ ...value, items: value.items.filter((each) => each.id !== item.id) });
                          }}
                        />
                        <Icon name={item.kind === 'folder' ? 'folder-closed' : item.kind === 'selection' ? 'quote' : 'file'} size={12} />
                        <span>{item.preview}</span>
                      </label>
                      <RoleMenu item={item} onSelect={(role) => updateRole(item.id, role)} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

registerContextSource<Resources>({
  id: 'resources', title: '리소스', detail: '어떤 문서와 자료를 바탕으로 일할지 정합니다', icon: 'library', order: 20,
  schema: Resources,
  initial: { reach: 'all', items: [] },
  summarize: (_, { reach, items }) => (reach === 'off' ? '리소스 안 봄' : items.length === 0 ? '작업 폴더 전체' : `리소스 ${items.length}개`),
  isActive: (_, { reach }) => reach === 'all',
  Panel: ResourcesPanel,
  resolve: (_, { reach, items }) => (reach === 'off' ? { items: [], onlyPicked: true } : { items, onlyPicked: false }),
  pin: ({ items }, item) => ({ reach: 'all', items: withItem(items, item.use === 'only' ? { ...item, use: 'first' } : item) }),
  followFiles: (value, moved) => ({
    ...value,
    items: value.items.flatMap((item) => {
      if (item.target.uri === null) return [item];
      const uri = moved(item.target.uri);
      if (uri === item.target.uri) return [item];
      const label = uri === null ? '' : baseName(uri);
      return uri === null ? [] : [{ ...item, target: { ...item.target, uri, label }, ...(item.preview === item.target.label && { preview: label }) }];
    }),
  }),
});
