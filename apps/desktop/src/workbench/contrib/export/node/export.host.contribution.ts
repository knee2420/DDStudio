import { toDocx, toEpub, toHtml, toPlainMarkdown, type ExportInput } from 'document-export';
import katex from 'katex';
import { writeFile } from 'node:fs/promises';
import { Disposable } from '../../../../base/common/lifecycle';
import { extensionOf, parentOf } from '../../../../base/common/path';
import { createLinkResolver } from '../../../../editor/common/linkResolver';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { IDocumentPrinter } from '../../../../platform/export/common/documentPrinter';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { INativeHost } from '../../../../platform/native/common/nativeHost';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { product } from '../../../../platform/product/common/product';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { EXPORT_FORMATS, PreviewExport, RunExport, type ExportDocument, type ExportFormat } from '../common/export';

const TYPES: Readonly<Record<string, string>> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };

class ExportHost extends Disposable {
  constructor(
    channel: IWindowChannel,
    entitlements: IEntitlementHostService,
    private readonly files: IFileHostService,
    private readonly native: INativeHost,
    private readonly printer: IDocumentPrinter,
    private readonly workspaces: IWorkspaceHostService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    this.register(
      channel.handle(PreviewExport, async ({ document }) => {
        entitlements.require('export');
        return this.telemetry.measure('features.export.preview', { attributes: { chapters: document.chapters.length } }, async () => ({
          html: await toHtml(await this.inputOf(document), document),
        }));
      }),
    );
    this.register(
      channel.handle(RunExport, async ({ document, format, place }, { signal }) => {
        entitlements.require('export');
        const name = `${document.title}.${EXPORT_FORMATS.find((each) => each.id === format)!.extension}`;
        const path = place === 'pick' ? await this.native.pickSavePath('내보내기', name) : null;
        if (place === 'pick' && path === null) return { uri: null, path: null };
        const bytes = await this.telemetry.measure('features.export.run', { attributes: { format, chapters: document.chapters.length } }, () => this.make(document, format, signal));
        if (path === null) return { uri: await this.files.create(parentOf(document.chapters[0]!.uri), name, bytes), path: null };
        await writeFile(path, bytes);
        return { uri: null, path };
      }),
    );
  }

  private async make(document: ExportDocument, format: ExportFormat, signal: AbortSignal): Promise<Uint8Array> {
    const input = await this.inputOf(document);
    switch (format) {
      case 'pdf':
        return this.printer.print(await toHtml(input, document), signal);
      case 'html':
        return Buffer.from(await toHtml(input, document));
      case 'docx':
        return toDocx(input);
      case 'epub':
        return toEpub(input, { idPrefix: product.applicationName });
      case 'markdown':
        return Buffer.from(await toPlainMarkdown(input));
    }
  }

  private async inputOf({ title, chapters }: ExportDocument): Promise<ExportInput> {
    const entries = await this.workspaces.require().files.listNames('', { recursive: true });
    const links = createLinkResolver(entries.flatMap(({ kind, path }) => (kind === 'file' ? [path] : [])));
    return {
      title,
      author: null,
      language: 'ko',
      chapters,
      renderMath: (tex, isBlock) => katex.renderToString(tex, { output: 'mathml', displayMode: isBlock, throwOnError: false, strict: 'ignore', maxSize: 20 }),
      readAsset: async (target, chapter) => {
        const uri = links.resolve(target, chapters[chapter]!.uri);
        const type = uri === null ? undefined : TYPES[extensionOf(uri)];
        if (uri === null || !type) return null;
        const { bytes } = await this.files.readBytes(uri);
        return { bytes, type, ...this.sizeOf(bytes) };
      },
    };
  }
  /** 크기를 모르는 그림(svg 같은 것)은 그리는 쪽이 정한다 */
  private sizeOf(bytes: Uint8Array): { width: number; height: number } | undefined {
    try {
      const { width, height } = this.native.editImage(bytes, {});
      return { width, height };
    } catch {
      return undefined;
    }
  }
}
hostContributions.register('export', ExportHost, [IWindowChannel, IEntitlementHostService, IFileHostService, INativeHost, IDocumentPrinter, IWorkspaceHostService, ITelemetryService]);
