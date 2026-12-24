import type { Target } from 'contracts';
import { listen } from '../../../../base/browser/dom';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { IChatService } from '../../chat/common/chatService';
import { ITaskViewService } from '../../../services/tasks/common/tasks';

export const IFollowService = createServiceIdentifier<IFollowService>('followService');
export interface IFollowService {
  readonly on: IObservable<boolean>;
  toggle(): boolean;
}

class FollowService extends Disposable implements IFollowService {
  readonly on = new ObservableValue(false);
  private readonly following = this.register(new DisposableStore());
  private last = '';

  constructor(
    private readonly tasks: ITaskViewService,
    private readonly editors: IEditorService,
    private readonly chat: IChatService,
  ) {
    super();
  }

  toggle(): boolean {
    const on = !this.on.get();
    this.on.set(on);
    this.following.clear();
    this.last = '';
    if (!on) return false;
    this.following.add(this.tasks.onDidAct(({ taskId, target }) => target && taskId === this.chat.current.get()?.taskId && this.goTo(target, taskId)));
    // 사람이 문서를 만지면 사람이 이긴다
    const stop = (event: Event) => {
      const element = this.editors.activeView.get()?.element;
      if (this.on.get() && element instanceof HTMLElement && event.target instanceof Node && element.contains(event.target)) this.toggle();
    };
    for (const type of ['wheel', 'pointerdown', 'keydown'] as const) this.following.add(listen(window, type, stop, { capture: true, passive: true }));
    return true;
  }
  private goTo(target: Target, taskId: string): void {
    // 에이전트가 보던 사본이 아니라 지금 문서로 간다
    const key = JSON.stringify([target.uri, target.sourceId, target.anchor]);
    if (key === this.last || (target.sourceId === null && !/\.[^./]+$/.test(target.uri ?? ''))) return;
    this.last = key;
    this.editors.open(target, { by: taskId }).catch(onUnexpectedError);
  }
}
registerSingleton(IFollowService, FollowService, [ITaskViewService, IEditorService, IChatService]);
