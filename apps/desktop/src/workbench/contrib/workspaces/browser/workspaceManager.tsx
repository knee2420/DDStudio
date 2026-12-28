import { Button } from 'design-kit/core/inputs/button';
import { Field } from 'design-kit/core/inputs/field';
import { Input } from 'design-kit/core/inputs/input';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useCallback, useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { workspaceNameProblem, type WorkspaceEntry } from '../../../../platform/workspaces/common/workspaces';
import { Icon } from '../../../browser/icons';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';

export const managing = new ObservableValue(false);

/** 최근 폴더를 열고 목록에서 빼고, 새로 만든다 */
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
  const [removing, setRemoving] = useState<string | null>(null);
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
  const forget = async (id: string) => {
    setRemoving(null);
    await service.forget(id).catch((error: unknown) => notifications.error(error, '목록에서 빼지 못했습니다'));
    await reload();
  };
  return (
    <div className="app-workspaces-body">
      <ul aria-label="최근 폴더">
        {entries?.length === 0 && <li className="app-empty">아직 연 폴더가 없습니다</li>}
        {entries?.map(({ id, name, location, exists }) => (
          <li key={id} data-current={id === current?.id || undefined}>
            <button type="button" disabled={!exists} onClick={() => void attempt(service.open(id), '열지 못했습니다')}>
              <b>{name}</b>
              <small>{exists ? location : `${location} · 폴더가 없어졌거나 옮겨졌습니다`}</small>
            </button>
            {id === current?.id ? (
              <Icon name="check" />
            ) : removing === id ? (
              <Button size="xs" variant="danger" onBlur={() => setRemoving(null)} onClick={() => void forget(id)}>목록에서 빼기</Button>
            ) : (
              <Button variant="ghost" size="icon" aria-label={`${name} 목록에서 빼기`} title="목록에서 빼기. 폴더는 지우지 않습니다" onClick={() => setRemoving(id)}><Icon name="close" /></Button>
            )}
          </li>
        ))}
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
