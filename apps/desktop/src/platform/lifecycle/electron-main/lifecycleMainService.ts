import type { BrowserWindow } from 'electron';
import { Disposable, toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import type { IWindowChannel } from '../../ipc/common/channels';
import { AnswerClosing, WindowClosing } from '../common/lifecycle';

/** 화면이 답하지 않으면 이만큼만 기다린다. 멈춘 화면 때문에 앱을 못 닫으면 안 된다 */
const WAIT_MS = 10_000;

/** 창을 닫기 전에 화면에 물어, 쓰던 글을 저장할 시간을 준다 */
export class LifecycleMainService extends Disposable {
  private answer: ((close: boolean) => void) | undefined;

  constructor(private readonly channel: IWindowChannel) {
    super();
    this.register(channel.handle(AnswerClosing, ({ close }) => this.answer?.(close)));
  }

  guard(window: BrowserWindow): IDisposable {
    let allowed = false;
    const onClose = (event: Electron.Event) => {
      if (allowed) return;
      event.preventDefault();
      if (this.answer) return;
      const done = (close: boolean) => {
        clearTimeout(timer);
        this.answer = undefined;
        if (!close || window.isDestroyed()) return;
        allowed = true;
        window.close();
      };
      const timer = setTimeout(() => done(true), WAIT_MS);
      this.answer = done;
      this.channel.notify(WindowClosing, {});
    };
    window.on('close', onClose);
    return toDisposable(() => window.off('close', onClose));
  }
}
