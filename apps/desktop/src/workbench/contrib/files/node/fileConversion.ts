import { placeImages } from 'document-parsers';
import { join } from 'node:path';
import { baseName, extensionOf, parentOf, withoutExtension } from '../../../../base/common/path';
import { Disposable } from '../../../../base/common/lifecycle';
import { IDocumentReader } from '../../../../platform/documentReader/common/documentReader';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { canConvert, ConvertFile } from '../common/fileConversion';

/** 읽기는 일꾼이 하고, 여기서는 저장만 한다. 다 읽은 다음에 쓰므로 읽지 못한 파일은 아무것도 남기지 않는다 */
class FileConversion extends Disposable {
  constructor(channel: IWindowChannel, reader: IDocumentReader, files: IFileHostService, workspaces: IWorkspaceHostService, entitlements: IEntitlementHostService) {
    super();
    this.register(
      channel.handle(ConvertFile, async ({ uri, folder }, { signal }) => {
        entitlements.require('convert');
        if (!canConvert(uri)) throw new AppError('invalid', `문서로 바꿀 수 없는 형식입니다: ${extensionOf(uri) || baseName(uri)}`);
        const { markdown, images } = await reader.convert(join(workspaces.require().rootPath, uri), signal);
        const addresses = new Map<number, string>();
        for (const { id, name, bytes } of images) {
          signal.throwIfAborted();
          addresses.set(id, await files.saveAttachment(uri, name, bytes, folder));
        }
        const made = await files.create(parentOf(uri), `${withoutExtension(baseName(uri))}.md`, new TextEncoder().encode(placeImages(markdown, addresses)));
        return { uri: made, images: addresses.size };
      }),
    );
  }
}
hostContributions.register('fileConversion', FileConversion, [IWindowChannel, IDocumentReader, IFileHostService, IWorkspaceHostService, IEntitlementHostService]);
