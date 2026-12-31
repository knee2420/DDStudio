import type { TreeProvider, TreeStore } from 'navigator';
import { TreeView } from 'navigator/react';
import { Button } from 'design-kit/core/inputs/button';
import { changeMarks } from 'version-control/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../browser/icons';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { buildChangeTree, placesOf, type ChangeNode, type ChangeTree } from '../common/changeTree';
import { CompareVersion, RestoreVersionCommand, type VersionChange } from '../common/versions';

export const toPackageChange = ({ uri, oldUri, ...change }: VersionChange) => ({ ...change, path: uri, ...(oldUri !== null && { oldPath: oldUri }) });

/** 트리는 그대로 두고 내용만 갈아 준다. 접어 둔 폴더가 다시 펴지지 않는다 */
function createProvider(first: ChangeTree) {
  let tree = first;
  const listeners = new Set<() => void>();
  const provider: TreeProvider = {
    getChildren: (id) => (tree.children.get(id) ?? []).map(({ id: childId, label, change }) => ({ id: childId, label, isFolder: change === null, ...(change?.oldUri && { detail: `← ${change.oldUri}` }) })),
    getAncestors: (id) => tree.ancestors.get(id) ?? [],
    onDidChange(listener) {
      const listen = () => listener();
      listeners.add(listen);
      return () => void listeners.delete(listen);
    },
  };
  return {
    provider,
    update(next: ChangeTree) {
      if (next === tree) return [];
      const added = next.folders.filter((id) => !tree.nodes.has(id));
      tree = next;
      for (const listener of listeners) listener();
      return added;
    },
  };
}

/** 마지막 커밋에서 바뀐 파일. 누르면 무엇이 바뀌었는지, 줄 끝의 단추로 열거나 되돌린다 */
export function ChangesTree({ changes, baseline }: { changes: readonly VersionChange[]; baseline: string }) {
  const commands = useService(ICommandService);
  const tree = useMemo(() => buildChangeTree(changes), [changes]);
  const [model] = useState(() => createProvider(tree));
  const store = useRef<TreeStore>(null);
  useEffect(() => {
    const added = model.update(tree);
    const view = store.current;
    if (view && added.length > 0) view.setExpanded([...view.getState().expanded, ...added]);
  }, [model, tree]);
  const marks = useMemo(() => changeMarks(changes.map(toPackageChange)), [changes]);

  const compare = ({ uri, oldUri }: VersionChange) => commands.run(CompareVersion, { from: baseline, uri, oldUri });
  const open = ({ uri }: VersionChange) => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor: null } });
  const restore = (nodes: readonly ChangeNode[]) => commands.run(RestoreVersionCommand, { id: baseline, uris: placesOf(nodes.flatMap((node) => node.changes)) });
  const nodeOf = ({ id }: { id: string }) => tree.nodes.get(id);

  return (
    <TreeView
      ref={store}
      provider={model.provider}
      label="바뀐 파일"
      initialExpanded={tree.folders}
      marks={marks}
      onOpen={(item) => {
        const change = nodeOf(item)?.change;
        if (change) compare(change);
      }}
      renderLabel={(item) => (nodeOf(item)?.change?.kind === 'deleted' ? <s>{item.label}</s> : item.label)}
      renderBadge={(item) => {
        const node = nodeOf(item);
        if (!node) return null;
        const { change } = node;
        return (
          // 줄을 누른 것으로 여기지 않게 한다
          <span className="app-change-actions" onClick={(event) => event.stopPropagation()}>
            {change && change.kind !== 'deleted' && <Button variant="ghost" size="icon" tabIndex={-1} aria-label={`${item.label} 열기`} title="문서 열기" onClick={() => open(change)}><Icon name="file" size={13} /></Button>}
            <Button variant="ghost" size="icon" tabIndex={-1} aria-label={`${item.label} 되돌리기`} title="마지막 커밋으로 되돌리기" onClick={() => restore([node])}><Icon name="undo" size={13} /></Button>
          </span>
        );
      }}
      menu={(items) => {
        const nodes = items.flatMap((item) => nodeOf(item) ?? []);
        if (nodes.length === 0) return [];
        const only = nodes.length === 1 ? nodes[0]!.change : null;
        return [
          ...(only ? [{ id: 'compare', label: '바뀐 곳 보기', onSelect: () => compare(only) }] : []),
          ...(only && only.kind !== 'deleted' ? [{ id: 'open', label: '문서 열기', onSelect: () => open(only) }] : []),
          ...(only ? ['separator' as const] : []),
          { id: 'restore', label: '마지막 커밋으로 되돌리기', danger: true, onSelect: () => restore(nodes) },
        ];
      }}
      empty="마지막 커밋에서 바뀐 것이 없습니다"
    />
  );
}
