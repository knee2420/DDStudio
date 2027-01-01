import { Citation, type CitationId, type Uri } from 'contracts';
import type { InTextOptions } from 'citation-manager';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';
import { defineSetting } from '../../../../platform/settings/common/settings';
import { defineRecords } from '../../../../platform/storage/common/records';

export const CitationRecords = defineRecords('citations', Citation);
/** `citation-manager`의 서지에 더하는 칸. 원문을 가지고 있으면 그것을 가리킨다 */
export const newCitationExtra = (): Pick<Citation, 'sourceId' | 'uri'> => ({ sourceId: null, uri: null });
/** 학술 검색. 바깥으로 나가는 것은 찾는 말뿐이다 */
export const SearchScholar = defineRequest('workbench.citations.search', { query: z.string().min(1).max(500), openAccessOnly: z.boolean() }, { citations: z.array(Citation), failed: z.array(z.object({ provider: z.string(), reason: z.string() })) }, { feature: 'citations' });

/** 에이전트가 서지를 더했을 때 */
export const CitationsChanged = defineNotice('workbench.citations.changed', { records: z.array(Citation) });

/** 고른 글이 있으면 그것을 찾을 말로 */
export const FindCitation = defineCommand('citation.find');
export const WriteReferenceList = defineCommand('citation.writeReferences');
export const CitationStyleSetting = defineSetting({ key: 'citations.style', title: '인용 양식', schema: z.enum(['apa', 'mla', 'chicago', 'ieee']), initial: 'apa' as 'apa' | 'mla' | 'chicago' | 'ieee' });

export const ICitationsService = createServiceIdentifier<ICitationsService>('citationsService');
export interface ICitationsService {
  readonly all: IObservable<readonly Citation[]>;
  find(citationId: CitationId): Citation | undefined;
  search(query: string, options: { openAccessOnly: boolean; signal: AbortSignal }): Promise<{ citations: Citation[]; failed: { provider: string; reason: string }[] }>;
  /** 같은 자료가 이미 있으면 그것에 채워 넣고 그것을 준다 */
  save(citation: Citation): Promise<Citation>;
  /** 고치면 본문에 적힌 것도 바뀐다 */
  update(citation: Citation): Promise<void>;
  remove(citationId: CitationId): Promise<void>;
  /** 본문에 적을 글 */
  linkOf(citation: Citation): string;
  /** 보고 있는 문서의 커서 자리에. 저장도 함께 된다 */
  insert(citation: Citation, options?: InTextOptions): Promise<void>;
  /** 문서에 적힌 nth번째 인용을 바꾸거나, null이면 뺀다 */
  change(uri: Uri, nth: number, options: InTextOptions | null): Promise<void>;
  writeReferences(uri: Uri): Promise<void>;
}
