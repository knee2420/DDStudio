import { Disposable } from '../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../base/common/observable';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface Question {
  title: string;
  detail: string;
  /** 하겠다는 단추의 글 */
  confirm: string;
}

/** 하기 전에 사람에게 묻는다. 그리는 쪽은 모른다 */
export const IDialogService = createServiceIdentifier<IDialogService>('dialogService');
export interface IDialogService {
  /** 지금 묻고 있는 것 */
  readonly asking: IObservable<Question | null>;
  /** 하겠다고 하면 true. 앞의 물음이 남아 있으면 그것은 그만둔 것으로 본다 */
  confirm(question: Question): Promise<boolean>;
  answer(yes: boolean): void;
}

class DialogService extends Disposable implements IDialogService {
  readonly asking = new ObservableValue<Question | null>(null);
  private settle: ((yes: boolean) => void) | null = null;

  confirm(question: Question): Promise<boolean> {
    this.answer(false);
    return new Promise((resolve) => {
      this.settle = resolve;
      this.asking.set(question);
    });
  }
  answer(yes: boolean): void {
    const settle = this.settle;
    this.settle = null;
    this.asking.set(null);
    settle?.(yes);
  }
  override dispose(): void {
    this.answer(false);
    super.dispose();
  }
}
registerSingleton(IDialogService, DialogService, []);
