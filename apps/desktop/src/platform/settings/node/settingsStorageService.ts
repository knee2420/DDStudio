import { z } from 'zod';
import { Disposable } from '../../../base/common/lifecycle';
import { hostContributions } from '../../instantiation/common/contributions';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { LoadSettings, SaveSetting } from '../common/settings';

const PREFIX = 'user.';
const Saved = z.object({ key: z.string(), value: z.unknown() });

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
