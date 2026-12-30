import type { Uri } from 'contracts';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { askedIn, IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { ICitationsService } from '../../../../workbench/contrib/citations/common/citations';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { WorkspaceRecords } from '../../../../workbench/services/records/browser/workspaceRecords';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../../workbench/services/workspace/common/workspace';
import { IWritingGuides } from '../../../services/writingGuides/common/writingGuides';
import { guideText } from '../../inlineWriting/common/prompts';
import { chunkBlocks, isIgnored, keepFindings, placeOf, proofBlocks, proofInstruction, proofPrompt, ProofRecords, readFindings, runIdOf, type Finding, type ProofCheck, type ProofRun } from '../common/checks';

export interface Progress {
  done: number;
  total: number;
}
export const IProofingService = createServiceIdentifier<IProofingService>('proofingService');
export interface IProofingService {
  readonly runs: IObservable<readonly ProofRun[]>;
  /** 지금 돌고 있는 것. 열쇠는 `runIdOf` */
  readonly running: IObservable<ReadonlyMap<string, Progress>>;
  /** 문서에서 누른 것이나 목록에서 고른 것 */
  readonly active: ObservableValue<string | null>;
  /** 지난번 뒤로 바뀐 문단만. 바뀐 것이 없으면 처음부터 모두 */
  run(uri: Uri, check: ProofCheck): Promise<void>;
  stop(uri: Uri, check: string): void;
  accept(runId: string, findingId: string): Promise<void>;
  setStatus(runId: string, findingId: string, status: Finding['status']): Promise<void>;
}

class ProofingService extends Disposable implements IProofingService {
  readonly running = new ObservableValue<ReadonlyMap<string, Progress>>(new Map());
  readonly active = new ObservableValue<string | null>(null);
  private readonly asking = new Map<string, AbortController>();
  private readonly records: WorkspaceRecords<typeof ProofRecords.schema>;

  constructor(channel: IContractChannel, workspaces: IWorkspaceService, files: IFileService, private readonly texts: ITextFileService, private readonly ask: IQuickAskService, private readonly guides: IWritingGuides, private readonly citations: ICitationsService, private readonly telemetry?: ITelemetryService) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, ProofRecords, ({ runId }) => runId));
    this.records.followFiles(files, ({ uri }) => uri, (run, uri) => ({ ...run, uri }));
  }
  get runs(): IObservable<readonly ProofRun[]> {
    return this.records.all;
  }

  async run(uri: Uri, check: ProofCheck): Promise<void> {
    const key = runIdOf(uri, check.id);
    if (this.asking.has(key)) return;
    const asking = new AbortController();
    this.asking.set(key, asking);
    this.progress(key, { done: 0, total: 1 });
    const reference = await this.texts.acquire(uri);
    const review = async (signal: AbortSignal) => {
      const { text } = reference.model;
      const blocks = proofBlocks(uri, text);
      if (blocks.length === 0) throw new AppError('invalid', '살필 글이 없습니다');
      const before = this.find(uri, check.id);
      const seen = new Set(before?.seen);
      const changed = blocks.filter(({ hash }) => !seen.has(hash));
      const isWhole = changed.length === 0;
      const kept = keepFindings(isWhole && before ? { ...before, seen: [] } : before, blocks, text);
      const chunks = chunkBlocks(isWhole ? blocks : changed);
      const context = [guideText(await this.guides.of(uri)), check.needsCitations ? this.citedIn(text) : ''].filter(Boolean).join('\n');
      const found: Finding[] = [];
      for (const [done, chunk] of chunks.entries()) {
        this.progress(key, { done, total: chunks.length });
        const answer = await this.ask.ask({ feature: 'ai.review', instruction: proofInstruction(check), prompt: proofPrompt(chunk, context) }, signal);
        const findings = readFindings(answer, chunk, text, () => createId('finding'));
        if (!findings) throw new AppError('io_error', '검토한 답을 알아보지 못했습니다. 다시 해 보세요', { retryable: true });
        found.push(...findings.filter((finding) => !isIgnored(finding, kept)));
      }
      // 고쳐진 글의 것은 여기서 떨어진다
      await this.records.save({ runId: before?.runId ?? key, uri, check: check.id, findings: [...kept, ...found], seen: blocks.map(({ hash }) => hash), ranAt: Date.now() });
      return found;
    };
    const work = () => this.ask.work({ kind: 'ask.review', title: check.title, session: `review/${uri}`, places: [askedIn(uri, null)], ended: reportOf }, review, asking.signal);
    try {
      await (this.telemetry ? this.telemetry.measure('features.proofing.run', { attributes: { check: check.id } }, work) : work());
    } finally {
      reference.dispose();
      this.asking.delete(key);
      this.progress(key, null);
    }
  }
  stop(uri: Uri, check: string): void {
    this.asking.get(runIdOf(uri, check))?.abort();
  }
  async accept(runId: string, findingId: string): Promise<void> {
    const run = this.records.find(runId);
    const finding = run?.findings.find((each) => each.findingId === findingId);
    if (!run || !finding || finding.fix === null) return;
    const reference = await this.texts.acquire(run.uri);
    try {
      const { model } = reference;
      const place = placeOf(model.text, finding);
      if (!place) throw new AppError('text_changed', '그 글이 이미 바뀌었습니다');
      model.setText(model.text.slice(0, place.start) + finding.fix + model.text.slice(place.end), { origin: 'person' });
    } finally {
      reference.dispose();
    }
    await this.setStatus(runId, findingId, 'accepted');
  }
  async setStatus(runId: string, findingId: string, status: Finding['status']): Promise<void> {
    const run = this.records.find(runId);
    if (!run) return;
    await this.records.save({ ...run, findings: run.findings.map((each) => (each.findingId === findingId ? { ...each, status } : each)) });
  }

  private find(uri: Uri, check: string): ProofRun | undefined {
    return this.runs.get().find((run) => run.uri === uri && run.check === check);
  }
  /** 본문이 인용한 것의 서지 */
  private citedIn(text: string): string {
    const ids = [...new Set([...text.matchAll(/\]\(#cite-([\w-]+)\)/g)].map((match) => match[1]!))];
    const lines = ids.flatMap((id) => {
      const found = this.citations.find(id);
      return found ? [`- ${found.authors.map(({ family }) => family).join(', ')} (${found.year ?? '연도 모름'}) ${found.title}${found.venue ? ` — ${found.venue}` : ''}`] : [];
    });
    return lines.length === 0 ? '' : `<인용한 자료>\n${lines.join('\n')}\n</인용한 자료>`;
  }
  private progress(key: string, progress: Progress | null): void {
    const next = new Map(this.running.get());
    if (progress) next.set(key, progress);
    else next.delete(key);
    this.running.set(next);
  }
}
/** 세션에 남길 답 */
function reportOf(found: readonly Finding[]): { summary: string; answer?: string } {
  if (found.length === 0) return { summary: '고칠 것이 없습니다' };
  const summary = `고칠 것 ${found.length}개를 찾았습니다`;
  return { summary, answer: `${summary}\n\n${found.map(({ quote, problem, fix }) => `- 「${quote}」: ${problem}${fix === null ? '' : ` → ${fix}`}`).join('\n')}` };
}
registerSingleton(IProofingService, ProofingService, [IWorkbenchChannel, IWorkspaceService, IFileService, ITextFileService, IQuickAskService, IWritingGuides, ICitationsService, ITelemetryService]);
