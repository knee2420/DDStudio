import { createScholarSearch, crossref, isSameWork, mergeCitations, openAlex } from 'citation-manager';
import type { Citation, CitationId } from 'contracts';
import { createId } from '../../../../base/common/ids';
import { IEnvironmentService } from '../../../../platform/environment/common/environment';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ICitationHostService, type ScholarAnswer } from './citationHost';
import { CitationRecords, CitationsChanged, newCitationExtra } from '../common/citations';

const TIMEOUT = 15_000;
const KEEP_MS = 10 * 60_000;
const KEEP_MAX = 50;
/** 찾기만 하고 담지 않은 것을 기억하는 수 */
const FOUND_MAX = 1000;

class CitationHostService implements ICitationHostService {
  readonly store: ICitationHostService['store'];
  /** 받은 답을 잠시 둔다. 같은 것을 다시 묻지 않는다 */
  private readonly answers = new Map<string, { at: number; answer: unknown }>();
  private readonly found = new Map<CitationId, Citation>();
  private readonly scholar = createScholarSearch<Citation>({ providers: [openAlex, crossref], extra: newCitationExtra, createId: () => createId('cite'), now: Date.now, fetchJson: (url, signal) => this.fetchJson(url, signal) });

  constructor(private readonly channel: IWindowChannel, database: IDatabase, workspaces: IWorkspaceHostService, private readonly environment: IEnvironmentService) {
    this.store = new RecordStore(database.records.citations, CitationRecords.schema, workspaces, (citation) => ({ id: citation.citationId, keys: { source_id: citation.sourceId } }));
  }

  async search(query: { query: string; openAccessOnly: boolean }, signal?: AbortSignal): Promise<ScholarAnswer> {
    const answer = await this.scholar.search({ ...query, signal });
    if (answer.citations.length === 0 && answer.failed.length > 1) throw new AppError('io_error', '학술 검색을 하지 못했습니다', { hint: '인터넷 연결을 확인하고 다시 해 보세요' });
    for (const citation of answer.citations) this.found.set(citation.citationId, citation);
    for (const id of this.found.keys()) {
      if (this.found.size <= FOUND_MAX) break;
      this.found.delete(id);
    }
    return answer;
  }

  async attach(ids: readonly CitationId[]): Promise<Citation[]> {
    const all = await this.store.list();
    const attached = ids.map((id) => {
      const saved = all.find((each) => each.citationId === id);
      if (saved) return saved;
      const citation = this.found.get(id);
      if (!citation) throw new AppError('not_found', `찾은 적 없는 서지입니다: ${id}`, { hint: 'citation.search로 먼저 찾고, 거기서 받은 번호를 쓰세요' });
      const at = all.findIndex((each) => isSameWork(each, citation));
      if (at < 0) {
        all.push(citation);
        return citation;
      }
      return (all[at] = mergeCitations(all[at]!, citation));
    });
    const records = [...new Set(attached)];
    await this.store.put(...records);
    this.channel.notify(CitationsChanged, { records });
    return attached;
  }

  private async fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
    const kept = this.answers.get(url);
    if (kept && Date.now() - kept.at < KEEP_MS) return kept.answer;
    const { scholarOrigin } = this.environment;
    const { pathname, search } = new URL(url);
    const timeout = AbortSignal.timeout(TIMEOUT);
    const response = await fetch(scholarOrigin ? new URL(pathname + search, scholarOrigin) : url, { headers: { accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) throw new Error(response.status === 429 ? '너무 자주 물었습니다. 잠시 뒤에 다시 하세요' : `답이 이상합니다 (${response.status})`);
    const answer: unknown = await response.json();
    this.answers.delete(url);
    this.answers.set(url, { at: Date.now(), answer });
    if (this.answers.size > KEEP_MAX) this.answers.delete(this.answers.keys().next().value!);
    return answer;
  }
}
registerSingleton(ICitationHostService, CitationHostService, [IWindowChannel, IDatabase, IWorkspaceHostService, IEnvironmentService]);
