import type { Contribution, DiffPane, DocumentEditor } from '../src/index';
import type { GroupId } from './groups';
import type { Spec } from './spec';

/**
 * 페이지 규약. "DDStudio 에디터 기능"의 불릿 하나 = 폴더 하나 = 페이지 하나.
 * 폴더에는 demo.ts, doc.md, roundtrip.md와 테스트를 둔다.
 * - BlockNote가 주는 기능: test/features/<불릿>/
 * - contrib: src/contrib/<기능>/test/<불릿>/
 * - 시작하기: test/exports/<페이지>/ (테스트는 export마다 따로 있다)
 * dev 페이지가 이 위치들을 자동으로 읽는다. 따로 등록할 곳이 없다.
 */
export interface Demo {
  /** 들어갈 묶음 (dev/groups.ts) */
  group: GroupId;
  /** 묶음 안 순서. 아웃라인에서 그 묶음의 몇 번째 불릿인지 적는다 */
  order: number;
  /** 페이지 제목. 불릿 이름과 같다 */
  title: string;
  /** 제목 아래 한두 줄 설명. 묶음 소개 페이지의 카드에도 쓴다 */
  description: string;
  /** 위키 본문 (Markdown). 보통 같은 폴더의 doc.md */
  doc: string;
  /** 이 블록의 명세. 있으면 본문 앞에 표로 나온다 */
  spec?: Spec;
  /** 라이브 데모에서 켜는 확장. 적지 않으면 contrib를 모두 켠다 */
  extensions?: Contribution[];
  /** 라이브 데모에 처음 띄울 Markdown. 보통 같은 폴더의 roundtrip.md */
  markdown: string;
  /** 라이브 데모가 열리면 할 일. 명령으로만 켜지는 기능에 쓴다 */
  onReady?: (editor: DocumentEditor) => void;
  /** 있으면 라이브 데모 자리에 두 모습을 견준 화면이 나온다 */
  compare?: { split: readonly DiffPane[]; unified: readonly DiffPane[] };
}
