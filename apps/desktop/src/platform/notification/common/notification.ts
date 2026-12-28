import type { ErrorCode } from 'contracts';
import { Emitter, type Event } from '../../../base/common/event';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { AppError } from '../../ipc/common/appError';

export interface Notice {
  level: 'info' | 'error';
  title: string;
  detail?: string;
  /** 단추 하나 */
  action?: { label: string; run: () => void };
}

export const INotificationService = createServiceIdentifier<INotificationService>('notificationService');
export interface INotificationService {
  readonly onDidNotify: Event<Notice>;
  info(title: string, options?: Pick<Notice, 'detail' | 'action'>): void;
  /** 실패를 사람의 말로 알린다. 사람이 그만둔 것은 알리지 않는다 */
  error(error: unknown, title?: string): void;
}

/** 본체의 설명은 개발자가 보는 것이라, 화면 문구는 종류로 고른다 */
const TEXTS: Readonly<Record<ErrorCode, string>> = {
  not_found: '찾을 수 없습니다',
  denied: '허락되지 않았습니다',
  locked: '다른 프로그램이 쓰고 있습니다',
  too_large: '너무 큽니다',
  outside: '작업 폴더 밖입니다',
  conflict: '그사이 바뀌었습니다',
  io_error: '읽거나 쓰지 못했습니다',
  invalid: '값이 맞지 않습니다',
  text_changed: '글이 바뀌어 그 자리를 찾지 못했습니다',
  cancelled: '취소했습니다',
  timeout: '답이 없습니다',
  needs_login: '로그인이 필요합니다',
  needs_sign_in: 'DDStudio에 로그인해야 합니다',
  needs_plan: '지금 요금제에서는 쓸 수 없습니다',
};
export const errorTitle = (error: unknown): string => TEXTS[AppError.from(error).code];

class NotificationService implements INotificationService {
  private readonly emitter = new Emitter<Notice>();
  readonly onDidNotify = this.emitter.event;

  info(title: string, options: Pick<Notice, 'detail' | 'action'> = {}): void {
    this.emitter.fire({ level: 'info', title, ...options });
  }
  error(error: unknown, title?: string): void {
    const { code, message } = AppError.from(error);
    if (code === 'cancelled') return;
    this.emitter.fire({ level: 'error', title: title ?? TEXTS[code], detail: title ? `${TEXTS[code]} · ${message}` : message });
  }
}
registerSingleton(INotificationService, NotificationService, []);
