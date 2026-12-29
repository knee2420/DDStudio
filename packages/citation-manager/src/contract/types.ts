import type { Citation, CitationId } from 'contracts';

export type NewCitation = Partial<Omit<Citation, 'citationId' | 'createdAt' | 'updatedAt'>> & { title: string };

export interface InTextOptions {
  /** 「Bae (2015)」처럼 문장 안에. 아니면 「(Bae, 2015)」 */
  narrative?: boolean;
  page?: string | null;
  /** 번호로 적는 양식에서 몇 번째인지 */
  number?: number;
}
export interface CitationStyle {
  id: string;
  title: string;
  /** 참고문헌을 이름 차례로 놓을지, 인용한 차례로 놓을지 */
  order: 'name' | 'cited';
  inText(citation: Citation, options: InTextOptions): string;
  reference(citation: Citation, number: number): string;
}

/** 문서에 적힌 인용 하나 */
export interface CitationLink {
  citationId: CitationId;
  start: number;
  end: number;
  label: string;
  narrative: boolean;
  page: string | null;
}

export interface ScholarQuery {
  query: string;
  max: number;
  openAccessOnly: boolean;
}
/** 학술 검색을 하는 곳 하나. 주소를 만들고 답을 읽기만 한다 */
export interface ScholarProvider {
  id: string;
  title: string;
  url(query: ScholarQuery): string;
  read(answer: unknown): NewCitation[];
}
export interface ScholarFound {
  citations: Citation[];
  /** 답하지 않은 곳. 있으면 사람에게 알린다 */
  failed: { provider: string; reason: string }[];
}
