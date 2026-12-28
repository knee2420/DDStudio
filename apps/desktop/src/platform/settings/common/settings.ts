import { z } from 'zod';
import type { IObservable } from '../../../base/common/observable';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineRequest } from '../../ipc/common/ipc';

export const LoadSettings = defineRequest('workbench.settings.load', {}, { values: z.record(z.string(), z.unknown()) });
export const SaveSetting = defineRequest('workbench.settings.save', { key: z.string().min(1), value: z.unknown() });

/** 설정 하나. 기능이 자기 것을 등록한다 */
export interface Setting<T> {
  readonly key: string;
  readonly title: string;
  readonly schema: z.ZodType<T>;
  readonly initial: T;
}
export const defineSetting = <T>(setting: Setting<T>): Setting<T> => setting;

export const ISettingsService = createServiceIdentifier<ISettingsService>('settingsService');
export interface ISettingsService {
  /** 저장된 값을 받아 온다. 화면을 그리기 전에 한 번 */
  load(): Promise<void>;
  /** 저장된 값이 모양에 맞지 않으면 처음 값 */
  observe<T>(setting: Setting<T>): IObservable<T>;
  set<T>(setting: Setting<T>, value: T): void;
}
