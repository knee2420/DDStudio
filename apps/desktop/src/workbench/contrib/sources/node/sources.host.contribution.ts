import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { Disposable } from '../../../../base/common/lifecycle';
import { formatInfo } from '../../../../platform/documentReader/common/documentReader';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { IImageHostService } from '../../../../platform/images/common/images';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { INativeHost } from '../../../../platform/native/common/nativeHost';
import { IWebContentExtractor } from '../../../../platform/webContentExtractor/common/webContentExtractor';
import { ReadCover } from '../../../common/documentCover';
import { keepWebPage } from '../common/keepWebPage';
import { keepWebRegion } from '../common/keepWebRegion';
import { ISourceHostService, type SourceRecord } from '../common/sourceHost';
import { AddSource, AddWebPage, AddWebRegion, CorrectSource, KeepSource, ListOutsideSources, ReadImage, ReadSource, ReadSourceText, RemoveSource, SummarizeSources } from '../common/sources';
import { writeScrap } from './scrapWriter';
import './sourceService';
import './sourceTools';

const MAX_SIZE = 300 * 1024 * 1024;

class SourcesHost extends Disposable {
  constructor(channel: IWindowChannel, sources: ISourceHostService, files: IFileHostService, native: INativeHost, images: IImageHostService, web: IWebContentExtractor, entitlements: IEntitlementHostService) {
    super();
    files.setSourceReader((sourceId) => sources.bytes(sourceId));
    this.register(
      channel.handle(SummarizeSources, async ({ targets }, { signal }) => {
        const { sources: found } = await sources.collect(targets);
        const described: SourceRecord[] = [];
        for (const record of found) described.push(await sources.describe(record, signal).catch(() => record));
        return { stats: { files: described.length, pages: described.reduce((sum, { info }) => sum + info.pages, 0) } };
      }),
    );
    this.register(
      channel.handle(AddSource, async ({ pick, name, bytes }) => {
        const added: SourceRecord[] = [];
        if (pick) {
          for (const path of await native.pickFiles()) {
            if ((await stat(path)).size > MAX_SIZE) throw new AppError('too_large', '300MB가 넘는 자료는 넣을 수 없습니다');
            added.push(await sources.add({ name: basename(path), bytes: new Uint8Array(await readFile(path)) }));
          }
        } else {
          if (name === null || bytes === null) throw new AppError('invalid', '파일의 이름과 내용이 있어야 합니다');
          if (bytes.byteLength > MAX_SIZE) throw new AppError('too_large', '300MB가 넘는 자료는 넣을 수 없습니다');
          added.push(await sources.add({ name, bytes }));
        }
        // 들이자마자 뒤에서 뜯어 둔다. 열거나 찾을 때 기다리지 않는다
        if (added.length > 0) await sources.inspect(added.map(({ info }) => info.sourceId), { pages: null, methods: {}, owner: null });
        return { sources: await sources.toInfos(added) };
      }),
    );
    this.register(
      channel.handle(AddWebPage, async (page, { signal }) => {
        entitlements.require('webViewer');
        const record = await keepWebPage(sources, web, page, signal);
        return { source: (await sources.toInfos([record]))[0]! };
      }),
    );
    this.register(
      channel.handle(AddWebRegion, async ({ region }, { signal }) => {
        entitlements.require('webAnalysis');
        return { sources: await sources.toInfos(await keepWebRegion(sources, region, signal)) };
      }),
    );
    this.register(channel.handle(ListOutsideSources, async () => ({ sources: await sources.toInfos(await sources.outside()) })));
    this.register(channel.handle(RemoveSource, ({ sourceId }) => sources.remove(sourceId)));
    this.register(
      channel.handle(ReadSource, async ({ sourceId, page }, { signal }) => {
        const record = await sources.describe(await sources.get(sourceId), signal);
        const first = record.range?.from ?? 1;
        await sources.ensurePages(sourceId, page !== null ? [page] : Array.from({ length: record.info.pages }, (_, index) => first + index), signal);
        return { pieces: await sources.pieces(sourceId, page ?? undefined) };
      }),
    );
    this.register(
      channel.handle(ReadSourceText, async ({ max, ...target }, { signal }) => {
        const { sourceId } = (await sources.resolve(target)).info;
        const { info, range } = await sources.describe(await sources.get(sourceId), signal);
        if (formatInfo(info.format)?.anchor !== 'page') {
          const text = await sources.readText(sourceId, signal);
          return { text: max === null ? text : text.slice(0, max) };
        }
        let text = '';
        const first = range?.from ?? 1;
        for (let page = first; page < first + info.pages && (max === null || text.length < max); page += 1) {
          await sources.ensurePages(sourceId, [page], signal);
          for (const piece of await sources.pieces(sourceId, page)) text += `${piece.text}\n`;
        }
        return { text: max === null ? text : text.slice(0, max) };
      }),
    );
    this.register(channel.handle(ReadImage, async ({ imageId, width }) => ({ bytes: await images.read(imageId, width) })));
    this.register(channel.handle(ReadCover, async ({ uri, width }, { signal }) => ({ bytes: await sources.pageImage((await sources.resolve({ uri, sourceId: null })).info.sourceId, 1, width, signal) })));
    this.register(channel.handle(CorrectSource, ({ fix }) => sources.correct(fix)));
    this.register(channel.handle(KeepSource, async ({ sourceId }) => ({ uri: await writeScrap(sources, files, sourceId) })));
  }
}
hostContributions.register('sources', SourcesHost, [IWindowChannel, ISourceHostService, IFileHostService, INativeHost, IImageHostService, IWebContentExtractor, IEntitlementHostService]);
