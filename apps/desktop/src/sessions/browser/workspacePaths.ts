import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../base/browser/useObservable';
import { onUnexpectedError } from '../../base/common/event';
import { useService } from '../../platform/instantiation/browser/serviceContext';
import { IEditorService } from '../../workbench/services/editor/common/editorService';
import { IDocumentIndex } from '../../workbench/services/files/common/documentIndex';
import { IFileService } from '../../workbench/services/files/common/fileService';
import { buildWorkspacePathIndex, orderWorkspacePaths, type WorkspacePath, type WorkspacePathIndex } from '../common/workspacePathOrder';

export type { WorkspacePath, WorkspacePathIndex };

/** 볼트 전체 파일·폴더(빈 폴더 포함) 색인과 폴더별 하위 파일 수. 파일·폴더 생성·삭제·이동 때만 갱신한다 */
export function useWorkspacePathIndex(): WorkspacePathIndex {
  const index = useService(IDocumentIndex);
  const files = useService(IFileService);
  const [state, setState] = useState<{ uris: readonly string[]; folders: readonly string[] }>({ uris: [], folders: [] });
  useEffect(() => {
    let left = false;
    const load = () =>
      void Promise.all([index.all(), index.allFolders()]).then(
        ([uris, folders]) => !left && setState({ uris, folders }),
        onUnexpectedError,
      );
    load();
    const subscription = files.onDidChange((changes) => changes.some(({ kind }) => kind !== 'changed') && load());
    return () => {
      left = true;
      subscription.dispose();
    };
  }, [index, files]);
  return useMemo(() => buildWorkspacePathIndex(state.uris, state.folders), [state]);
}

/** `@`로 부를 파일과 폴더. 활성/열린/최근 문서 → 상위 폴더 → 나머지 파일 순으로 둔다 */
export function useWorkspacePaths(): readonly WorkspacePath[] {
  const pathIndex = useWorkspacePathIndex();
  const editors = useService(IEditorService);
  const active = useObservable(editors.active);
  const tabs = useObservable(editors.tabs);
  const recent = useObservable(editors.recent);
  const activeUri = active?.uri ?? null;
  return useMemo(
    () => orderWorkspacePaths(pathIndex, { activeUri, tabUris: tabs.map((tab) => tab.uri), recentUris: recent }),
    [pathIndex, activeUri, tabs, recent],
  );
}
