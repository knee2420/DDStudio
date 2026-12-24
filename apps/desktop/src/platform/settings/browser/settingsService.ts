import { onUnexpectedError } from '../../../base/common/event';
import { ObservableValue, type IObservable } from '../../../base/common/observable';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IWorkbenchChannel } from '../../ipc/common/channels';
import type { IContractChannel } from '../../ipc/common/ipc';
import { ISettingsService, LoadSettings, SaveSetting, type Setting } from '../common/settings';

class SettingsService implements ISettingsService {
  private saved: Record<string, unknown> = {};
  private readonly values = new Map<string, ObservableValue<any>>();

  constructor(private readonly channel: IContractChannel) {}

  async load(): Promise<void> {
    this.saved = (await this.channel.call(LoadSettings, {})).values;
  }

  observe<T>(setting: Setting<T>): IObservable<T> {
    return this.value(setting);
  }

  set<T>(setting: Setting<T>, value: T): void {
    this.value(setting).set(value);
    this.channel.call(SaveSetting, { key: setting.key, value }).catch(onUnexpectedError);
  }

  private value<T>(setting: Setting<T>): ObservableValue<T> {
    let value = this.values.get(setting.key) as ObservableValue<T> | undefined;
    if (!value) {
      const saved = setting.schema.safeParse(this.saved[setting.key]);
      this.values.set(setting.key, (value = new ObservableValue(saved.success ? saved.data : setting.initial)));
    }
    return value;
  }
}
registerSingleton(ISettingsService, SettingsService, [IWorkbenchChannel]);
