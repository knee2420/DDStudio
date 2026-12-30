/** 지은이 하나. 단체면 이름을 family에 다 적는다 */
export interface CitationAuthor {
  family: string;
  given: string;
}
/** 서지 하나. 모르는 것은 null이다. 원문을 어디에 두었는지 같은 것은 앱이 칸을 더한다 */
export interface Citation {
  citationId: string;
  kind: 'article' | 'book' | 'report' | 'web' | 'document';
  title: string;
  authors: CitationAuthor[];
  year: number | null;
  /** 실린 곳이나 펴낸 곳 */
  venue: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  doi: string | null;
  url: string | null;
  abstract: string;
  /** 다른 글이 인용한 수. 모르면 null */
  citedBy: number | null;
  /** 무료로 볼 수 있는지. 모르면 null */
  openAccess: boolean | null;
  /** 찾은 것, 직접 적은 것, 파일에서 가져온 것 */
  origin: 'search' | 'manual' | 'import';
  createdAt: number;
  updatedAt: number;
}
/** 앱이 더한 칸. 패키지는 뜻을 모르고 그대로 들고 다닌다 */
export type CitationExtra<C extends Citation> = Omit<C, keyof Citation>;
export type NewCitation<C extends Citation = Citation> = Partial<Omit<Citation, 'citationId' | 'createdAt' | 'updatedAt'> & CitationExtra<C>> & { title: string };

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
export interface ScholarFound<C extends Citation = Citation> {
  citations: C[];
  /** 답하지 않은 곳. 있으면 사람에게 알린다 */
  failed: { provider: string; reason: string }[];
}
