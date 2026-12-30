import type { SourceId } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { WorkspaceRecords } from '../../../../workbench/services/records/browser/workspaceRecords';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { readSummary, SUMMARY_INSTRUCTION, SummaryRecords, summaryPrompt, type SourceSummary } from '../common/reader';

export const IReaderService = createServiceIdentifier<IReaderService>('readerService');
export interface IReaderService {
  readonly summaries: IObservable<readonly SourceSummary[]>;
  /** 지금 요약하고 있는 자료 */
  readonly running: IObservable<ReadonlySet<SourceId>>;
  summarize(sourceId: SourceId, title: string): Promise<void>;
  stop(sourceId: SourceId): void;
}
class ReaderService extends Disposable implements IReaderService {
  readonly running = new ObservableValue<ReadonlySet<SourceId>>(new Set());
  private readonly asking = new Map<SourceId, AbortController>();
  private readonly records: WorkspaceRecords<typeof SummaryRecords.schema>;
  constructor(channel: IContractChannel, workspaces: IWorkspaceService, private readonly sources: ISourcesService, private readonly ask: IQuickAskService, private readonly telemetry?: ITelemetryService) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, SummaryRecords, ({ sourceId }) => sourceId));
  }
  get summaries(): IObservable<readonly SourceSummary[]> {
    return this.records.all;
  }
  async summarize(sourceId: SourceId, title: string): Promise<void> {
    if (this.asking.has(sourceId)) return;
    const asking = new AbortController();
    this.asking.set(sourceId, asking);
    this.running.set(new Set(this.asking.keys()));
    const write = async (signal: AbortSignal) => {
      const pieces = (await this.sources.pieces(sourceId, null)).filter(({ text }) => text.trim() !== '');
      if (pieces.length === 0) throw new AppError('invalid', '글자를 읽을 수 없는 자료입니다. 영역을 골라 물어보세요');
      const { prompt, coverage } = summaryPrompt(title, pieces);
      const sections = readSummary(await this.ask.ask({ feature: 'reader', instruction: SUMMARY_INSTRUCTION, prompt }, signal), pieces);
      if (sections.length === 0) throw new AppError('invalid', '근거를 댄 요약이 오지 않았습니다. 다시 해 보세요', { retryable: true });
      await this.records.save({ sourceId, sections, coverage, createdAt: Date.now() });
      return sections;
    };
    const work = () => this.ask.work({ kind: 'ask.summary', title: `${title} 요약`, session: `summary/${sourceId}`, places: [{ uri: null, sourceId, snapshotId: null, anchor: null, label: title }], ended: (sections) => ({ summary: '요약했습니다', answer: sections.map(({ title: heading, lines }) => `**${heading}**\n\n${lines.map(({ text }) => `- ${text}`).join('\n')}`).join('\n\n') }) }, write, asking.signal);
    try {
      await (this.telemetry ? this.telemetry.measure('features.reader.summarize', work) : work());
    } finally {
      this.asking.delete(sourceId);
      this.running.set(new Set(this.asking.keys()));
    }
  }
  stop(sourceId: SourceId): void {
    this.asking.get(sourceId)?.abort();
  }
}
registerSingleton(IReaderService, ReaderService, [IWorkbenchChannel, IWorkspaceService, ISourcesService, IQuickAskService, ITelemetryService]);
