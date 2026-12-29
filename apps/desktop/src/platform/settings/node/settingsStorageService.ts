import { z } from 'zod';
import { Disposable } from '../../../base/common/lifecycle';
import { hostContributions } from '../../instantiation/common/contributions';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { LoadSettings, SaveSetting, type Setting } from '../common/settings';

const PREFIX = 'user.';
const Saved = z.object({ key: z.string(), value: z.unknown() });

/** 본체에서 사람이 고른 값을 읽는다. 없거나 모양이 다르면 처음 값 */
export async function readSetting<T>({ records }: Pick<IDatabase, 'records'>, setting: Setting<T>): Promise<T> {
  const saved = Saved.safeParse(await records.settings.get(PREFIX + setting.key));
  const value = setting.schema.safeParse(saved.data?.value);
  return value.success ? value.data : setting.initial;
}

class SettingsStorage extends Disposable {
  constructor(channel: IWindowChannel, { records }: IDatabase) {
    super();
    this.register(
      channel.handle(LoadSettings, async () => {
        const found = (await records.settings.list()).map((item) => Saved.safeParse(item));
        return { values: Object.fromEntries(found.flatMap(({ data }) => (data ? [[data.key, data.value]] : []))) };
      }),
    );
    this.register(channel.handle(SaveSetting, ({ key, value }) => records.settings.put({ id: PREFIX + key, workspaceId: '', keys: {}, body: { key, value } })));
  }
}
hostContributions.register('settings', SettingsStorage, [IWindowChannel, IDatabase]);
