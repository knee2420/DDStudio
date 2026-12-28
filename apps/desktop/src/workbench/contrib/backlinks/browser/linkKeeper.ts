import { z } from 'zod';
import { Disposable } from '../../../../base/common/lifecycle';
import { baseName } from '../../../../base/common/path';
import type { INotificationService } from '../../../../platform/notification/common/notification';
import { defineSetting, type ISettingsService } from '../../../../platform/settings/common/settings';
import type { FileMove, IFileService } from '../../../services/files/common/fileService';
import type { ISearchIndexService, LinkFix } from '../../../services/searchIndex/common/searchIndex';
import type { ITextFileService } from '../../../services/textfile/common/textfiles';

export const KeepLinksSetting = defineSetting({ key: 'links.updateOnMove', title: '이름을 바꾸면 링크도 고치기', schema: z.boolean(), initial: true });

/** 문서의 이름을 바꾸거나 옮기면, 그 문서를 이은 글도 새 이름을 가리키게 한다 */
export class LinkKeeper extends Disposable {
  constructor(
    files: IFileService,
    private readonly texts: ITextFileService,
    private readonly index: ISearchIndexService,
    private readonly settings: ISettingsService,
    private readonly notifications: INotificationService,
  ) {
    super();
    this.register(files.onWillMove((move) => this.prepare(move)));
  }

  private async prepare(move: FileMove): Promise<() => Promise<void>> {
    const isOn = this.settings.observe(KeepLinksSetting).get();
    let fixes: readonly LinkFix[] = [];
    if (isOn) {
      if (this.index.status.get().phase === 'indexing') this.notifications.info('이어진 문서를 확인하고 있습니다');
      try {
        // 방금 적은 링크까지 고치려면 파일에 있어야 한다
        const open = this.texts.models.map((model) => model.uri);
        await this.texts.saveAll();
        fixes = await this.index.planFixes(move, open);
      } catch (error) {
        this.notifications.error(error, '이어진 문서를 찾지 못해 링크는 그대로 둡니다');
      }
    }
    return async () => {
      const { links, documents, failed } = await this.index.fix(move, fixes);
      if (failed.length > 0) this.notifications.error(new Error(failed.map(baseName).join(', ')), `링크를 고치지 못한 문서가 ${failed.length}개 있습니다`);
      else if (links > 0) this.notifications.info(`문서 ${documents}개의 링크 ${links}곳을 새 이름으로 고쳤습니다`);
    };
  }
}
