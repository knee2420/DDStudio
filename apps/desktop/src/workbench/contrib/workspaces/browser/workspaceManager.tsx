import { Pressable } from 'design-kit/core/inputs/pressable';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Field } from 'design-kit/core/inputs/field';
import { Input } from 'design-kit/core/inputs/input';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { Menu } from 'design-kit/core/overlays/menu';
import { useCallback, useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { workspaceNameProblem, type WorkspaceEntry } from '../../../../platform/workspaces/common/workspaces';
import { Icon } from '../../../browser/icons';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';

export const managing = new ObservableValue(false);

/** 폴더를 열고, 만들고, 이름을 바꾸고, 옮기고, 목록에서 뺀다 */
export function WorkspaceManager() {
  const open = useObservable(managing);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => managing.set(next)}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup className="app-workspaces">
            <Dialog.Title>작업 폴더 관리</Dialog.Title>
            <Dialog.Description>작업 폴더는 컴퓨터의 보통 폴더입니다. 파일은 그 폴더에 그대로 있습니다.</Dialog.Description>
            <Manager />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Manager() {
  const service = useService(IWorkspaceService);
  const notifications = useService(INotificationService);
  const { current } = useObservable(service.state);
  const [entries, setEntries] = useState<readonly WorkspaceEntry[] | null>(null);
  const dialogs = useService(IDialogService);
  const [renaming, setRenaming] = useState<string | null>(null);
  const reload = useCallback(() => service.list().then(setEntries, (error: unknown) => notifications.error(error)), [service, notifications]);
  useEffect(() => void reload(), [reload]);
  /** 열리면 창을 닫는다. 그만두면 그대로 둔다 */
  const attempt = async (work: Promise<unknown>, title: string) => {
    try {
      if (await work) managing.set(false);
    } catch (error) {
      notifications.error(error, title);
      void reload();
    }
  };
  /** 고친 뒤에도 창은 그대로 둔다 */
  const change = async (work: () => Promise<unknown>, title: string) => {
    try {
      await work();
    } catch (error) {
      notifications.error(error, title);
    }
    await reload();
  };
  const forget = async ({ id, name }: WorkspaceEntry) => {
    if (await dialogs.confirm({ title: `「${name}」을 목록에서 뺄까요?`, detail: '폴더와 파일, 대화는 지우지 않습니다. 같은 폴더를 다시 열면 이어집니다.', confirm: '목록에서 빼기' })) await change(() => service.forget(id), '목록에서 빼지 못했습니다');
  };
  return (
    <div className="app-workspaces-body">
      <ul aria-label="작업 폴더">
        {entries?.length === 0 && <li className="app-empty">아직 연 폴더가 없습니다</li>}
        {entries?.map((entry) => {
          const { id, name, location, exists } = entry;
          const isCurrent = id === current?.id;
          if (renaming === id) {
            return (
              <li key={id}>
                <RenameForm
                  name={name}
                  onCancel={() => setRenaming(null)}
                  onRename={(next) => {
                    setRenaming(null);
                    void change(() => service.rename(id, next), '이름을 바꾸지 못했습니다');
                  }}
                />
              </li>
            );
          }
          return (
            <li key={id} data-current={isCurrent || undefined}>
              <Pressable variant="row" disabled={!exists} onClick={() => void attempt(service.open(id), '열지 못했습니다')}>
                <b>{name}{isCurrent && <Icon name="check" size={12} />}</b>
                <small>{exists ? location : [location, '폴더가 없어졌거나 옮겨졌습니다'].filter(Boolean).join(' · ')}</small>
              </Pressable>
              <Menu.Root>
                <Menu.Trigger render={<IconButton label={`${name} 더 보기`} title="더 보기" />}><Icon name="more" /></Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner align="end">
                    <Menu.Popup>
                      {exists ? (
                        <>
                          <Menu.Item onClick={() => setRenaming(id)}>이름 바꾸기</Menu.Item>
                          <Menu.Item onClick={() => void change(() => service.move(id), '옮기지 못했습니다')}>다른 곳으로 옮기기</Menu.Item>
                        </>
                      ) : (
                        <Menu.Item onClick={() => void change(() => service.relink(id), '잇지 못했습니다')}>폴더 다시 잇기</Menu.Item>
                      )}
                      {!isCurrent && (
                        <>
                          <Menu.Separator />
                          <Menu.Item onClick={() => void forget(entry)}>목록에서 빼기</Menu.Item>
                        </>
                      )}
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </li>
          );
        })}
      </ul>
      <div>
        <NewWorkspace onCreate={(name) => void attempt(service.create(name), '만들지 못했습니다')} />
        <section>
          <h3>있는 폴더 열기</h3>
          <p>옵시디언 볼트도 그대로 열 수 있습니다</p>
          <Button variant="outline" onClick={() => void attempt(service.open(null), '열지 못했습니다')}>폴더 고르기</Button>
        </section>
      </div>
    </div>
  );
}

function RenameForm({ name, onRename, onCancel }: { name: string; onRename: (name: string) => void; onCancel: () => void }) {
  const [next, setNext] = useState(name);
  const problem = workspaceNameProblem(next.trim());
  return (
    <form
      className="app-workspaces-rename"
      onSubmit={(event) => {
        event.preventDefault();
        if (problem) return;
        if (next.trim() === name) onCancel();
        else onRename(next.trim());
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // 창까지 닫히지 않게 한다
        event.stopPropagation();
        onCancel();
      }}
    >
      <Input size="sm" autoFocus aria-label="새 이름" value={next} spellCheck={false} onFocus={(event) => event.target.select()} onChange={(event) => setNext(event.target.value)} />
      <Button type="submit" size="xs" variant="primary" disabled={problem !== null}>바꾸기</Button>
      <Button size="xs" variant="ghost" onClick={onCancel}>취소</Button>
      {problem ? <p role="alert">{problem}</p> : <p>컴퓨터의 폴더 이름도 함께 바뀝니다</p>}
    </form>
  );
}

function NewWorkspace({ onCreate }: { onCreate: (name: string) => void }) {
  const [name, setName] = useState('');
  const problem = name === '' ? null : workspaceNameProblem(name.trim());
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && !problem) onCreate(name.trim());
      }}
    >
      <h3>새로 만들기</h3>
      <Field invalid={problem !== null}>
        <Field.Label>이름</Field.Label>
        <Input size="sm" value={name} spellCheck={false} onChange={(event) => setName(event.target.value)} />
        {problem && <p role="alert">{problem}</p>}
      </Field>
      <Button type="submit" variant="primary" disabled={name.trim() === '' || problem !== null}>둘 곳 고르고 만들기</Button>
    </form>
  );
}
