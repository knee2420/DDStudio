import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Dialog } from 'design-kit/core/overlays/dialog';
import type { Uri } from 'contracts';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { baseName, joinPath, parentOf } from '../../../../base/common/path';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { IFileService } from '../../../services/files/common/fileService';

/** 옮기려는 것. 없으면 창도 없다 */
export const moving = new ObservableValue<readonly Uri[] | null>(null);

export function MoveDialog() {
  const uris = useObservable(moving);
  return (
    <Dialog.Root open={uris !== null} onOpenChange={(open) => !open && moving.set(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport><Dialog.Popup>{uris && <Folders uris={uris} />}</Dialog.Popup></Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Folders({ uris }: { uris: readonly Uri[] }) {
  const files = useService(IFileService);
  const index = useService(IDocumentIndex);
  const notifications = useService(INotificationService);
  const [folders, setFolders] = useState<readonly Uri[]>([]);
  const [query, setQuery] = useState('');
  useEffect(() => void index.allFolders().then((found) => setFolders(['', ...found])), [index]);
  const canMove = (folder: Uri) => uris.every((uri) => folder !== uri && !folder.startsWith(`${uri}/`)) && uris.some((uri) => parentOf(uri) !== folder);
  const shown = folders.filter((folder) => (folder || '맨 위').toLowerCase().includes(query.trim().toLowerCase()));
  const move = async (folder: Uri) => {
    moving.set(null);
    try {
      await files.moveAll(uris.filter((uri) => parentOf(uri) !== folder).map((uri) => ({ from: uri, to: joinPath(folder, baseName(uri)) })));
      notifications.info(`「${folder || '맨 위'}」로 옮겼습니다`);
    } catch (error) {
      notifications.error(error, '옮기지 못했습니다');
    }
  };
  return (
    <>
      <Dialog.Title>다른 폴더로 옮기기</Dialog.Title>
      <Dialog.Description>{uris.length === 1 ? baseName(uris[0]!) : `${uris.length}개`}. 이은 링크도 함께 고칩니다.</Dialog.Description>
      <Input autoFocus aria-label="폴더 찾기" placeholder="폴더 찾기" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { const first = shown.find(canMove); if (event.key === 'Enter' && !event.nativeEvent.isComposing && first !== undefined) void move(first); }} />
      <div className="app-move-list" role="group" aria-label="폴더">{shown.map((folder) => <Pressable key={folder} variant="row" disabled={!canMove(folder)} onClick={() => void move(folder)}>{folder || '맨 위'}</Pressable>)}</div>
      <Dialog.Footer><Dialog.Close render={<Button variant="ghost" />}>취소</Dialog.Close></Dialog.Footer>
    </>
  );
}
