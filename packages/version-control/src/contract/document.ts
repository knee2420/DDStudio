/**
 * 문서를 어떻게 나눌지는 편집기가 안다. 이 패키지는 문법을 모르고, 넘겨받은 블록의 자리와 규칙으로만 견준다.
 * 편집기에 새 블록이 생겨도 여기는 고치지 않는다.
 */
export interface DocumentBlock {
  /** 편집기가 부르는 이름. 같은지 다른지만 본다 */
  kind: string;
  /** 사람에게 보일 종류의 이름 */
  label?: string;
  /** 이 블록에 적힌 제목. 안의 것을 따로 보일 때 어느 블록인지 알린다 */
  title?: string;
  /** 원문의 자리. `text.slice(start, end)`가 이 블록이다 */
  start: number;
  end: number;
  /** 이 블록을 담은 블록이 목록의 몇 번째인지. 맨 바깥이면 null. 담은 것이 먼저 나온다 */
  parent: number | null;
  /** 변경을 정하는 단위. inside면 안의 블록마다, whole이면 통째로 */
  unit: 'whole' | 'inside';
  /** 견주거나 그릴 때 다르게 다뤄야 하는 것만. table은 `|`로 적은 표, properties는 맨 앞의 YAML이다 */
  role?: 'paragraph' | 'listItem' | 'table' | 'code' | 'properties';
}

/** 문서를 블록으로 나눈다. 문서에 나온 순서대로 준다 */
export type ReadDocumentBlocks = (text: string) => readonly DocumentBlock[];
