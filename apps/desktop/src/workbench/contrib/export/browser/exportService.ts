import type { Uri } from 'contracts';
import { ObservableValue } from '../../../../base/common/observable';
import { documentName } from '../../../../editor/common/linkResolver';
import { readBlocks } from '../../../../editor/common/documentText';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { getExportExtras, IExportService, PreviewExport, RunExport, type ExportDocument, type ExportFormat, type ExportRequest } from '../common/export';

/** 아웃라인은 제목과 목록으로 */
function outlineText(uri: Uri, text: string): string {
  const blocks = readBlocks(uri, text);
  const depths = new Map<string, number>();
  const lines = blocks.flatMap(({ nodeId, parentId, text: own }) => {
    const depth = parentId === null || parentId === undefined ? 0 : (depths.get(parentId) ?? -1) + 1;
    depths.set(nodeId, depth);
    return own.trim() ? [`${'  '.repeat(depth)}- ${own.replace(/\n/g, ' ')}`] : [];
  });
  return `# ${documentName(uri)}\n\n${lines.join('\n')}\n`;
}

class ExportService implements IExportService {
  readonly asking = new ObservableValue<ExportRequest | null>(null);
  constructor(
    private readonly channel: IContractChannel,
    private readonly texts: ITextFileService,
    private readonly services: IInstantiationService,
  ) {}

  ask(request: ExportRequest | null): void {
    this.asking.set(request);
  }
  async prepare({ title, uris }: ExportRequest, { extras, paper, contents }: Parameters<IExportService['prepare']>[1]): Promise<ExportDocument> {
    const chapters = [];
    for (const uri of uris) {
      const file = await this.texts.acquire(uri);
      let markdown = file.model.text;
      file.dispose();
      if (isOutline(uri)) markdown = outlineText(uri, markdown);
      for (const extra of getExportExtras()) if (extras[extra.id] ?? extra.initial) markdown = await extra.apply(this.services, uri, markdown);
      chapters.push({ uri, title: documentName(uri), markdown });
    }
    return { title, chapters, paper, contents };
  }
  async preview(document: ExportDocument): Promise<string> {
    return (await this.channel.call(PreviewExport, { document })).html;
  }
  run(document: ExportDocument, format: ExportFormat, place: 'beside' | 'pick') {
    return this.channel.call(RunExport, { document, format, place });
  }
}
registerSingleton(IExportService, ExportService, [IWorkbenchChannel, ITextFileService, IInstantiationService]);
