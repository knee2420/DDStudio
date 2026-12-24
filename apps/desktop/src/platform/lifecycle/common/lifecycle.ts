import { z } from 'zod';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import type { IDisposable } from '../../../base/common/lifecycle';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

/** 창을 닫아도 되는지 묻는다. 쓰던 글을 저장할 시간을 준다 */
export const WindowClosing = defineNotice('workbench.window.closing', {});
export const AnswerClosing = defineRequest('workbench.window.answerClosing', { close: z.boolean() });

export const ILifecycleService = createServiceIdentifier<ILifecycleService>('lifecycleService');
export interface ILifecycleService {
  /** 닫기 전에 할 일. false를 돌려주면 닫지 않는다 */
  onWillClose(participant: () => boolean | Promise<boolean>): IDisposable;
}
