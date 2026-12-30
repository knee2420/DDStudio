/** 저장 표기에 적는 속성 하나 */
export interface SyntaxAttribute {
  /** 없으면 뜻이 없는 것 */
  required?: true;
  /** 정해진 값. 없으면 아무 글이나 */
  values?: readonly string[];
  note?: string;
  /** 사람이 읽는 글. 본문처럼 찾아 바꿔도 된다. 없으면 이름이나 주소, 크기다 */
  words?: true;
}

/**
 * 화면에서 조작하는 개별 기능·속성의 실제 저장 상태
 * - saved: .md에 그대로 저장·복원됨
 * - conditional: 특정 조건(허용된 부모 블록 등)에서만 저장됨
 * - unsaved-ui: 화면에 버튼/메뉴가 켜져 있지만 .md에 저장되지 않음 (정리 대상)
 * - hidden-prop: 편집기 스키마에만 존재하고 화면 UI는 꺼 둔 내부 속성
 */
export type SyntaxCapabilityStatus = 'saved' | 'conditional' | 'unsaved-ui' | 'hidden-prop';

/** 기능이 나타나는 메뉴 위치: 상단 선택 툴바(SelectionMenu) vs 블록 왼쪽 ⋮⋮ 손잡이(BlockMenu) */
export type SyntaxCapabilityMenu = 'selection' | 'block';

export interface SyntaxCapability {
  /** 이 버튼·메뉴가 나타나는 창구 */
  menu: SyntaxCapabilityMenu;
  /** 사람이 화면에서 보는 버튼·메뉴 이름 */
  label: string;
  /** 대응되는 블록 속성·서식 키 (있을 때) */
  prop?: string;
  /** 저장되는 표기 예시 또는 허용 조건 */
  markdown?: string;
  status: SyntaxCapabilityStatus;
  note?: string;
}

/** 읽은 블록의 구실. 글을 견주거나 이어 붙일 때 다르게 다뤄야 하는 것에만 적는다 */
export type BlockRole = 'paragraph' | 'listItem' | 'table' | 'code' | 'properties';

/** 원문에서 읽은 블록이 편집기의 블록과 다른 점. 같으면 적지 않는다 */
export interface BlockReading {
  /** `readDocumentBlocks`가 붙이는 이름. 없으면 `name`과 같다 */
  type?: string;
  /** 고친 곳을 묶어 보일 때의 짧은 이름. 없으면 `title`과 같다 */
  title?: string;
  /** 안에 블록을 담는다. `:::이름` … `:::`으로 적은 것은 이 한 줄이면 안쪽까지 읽는다 */
  holdsBlocks?: true;
  /** 고친 것을 정하는 단위. 없으면 블록을 담는 것은 안의 블록마다, 나머지는 통째로 정한다 */
  approve?: 'whole' | 'inside';
  role?: BlockRole;
}

/** 읽은 블록 하나를 다루는 규칙. 편집기, 에이전트, 비교 화면이 모두 이것을 따른다 */
export interface BlockRule {
  type: string;
  title: string;
  holdsBlocks: boolean;
  approve: 'whole' | 'inside';
  role?: BlockRole;
}

/** 표기가 가리키는 것. `by` 속성에 적혀 있다 */
export interface SyntaxReference {
  /** 작업 폴더의 문서, 태그, 주소(파일이나 웹) */
  to: 'document' | 'tag' | 'address';
  by: string;
  /** 줄임 표기로 적은 것. `target`(태그면 `tag`)이라는 이름의 묶음이 가리키는 것이다. 문서를 열지 않고 훑을 때 쓴다 */
  typed?: RegExp;
}

/**
 * 표기를 문장 안에서 읽는 법. 찾기, 자리 찾기, 자료 목록, 색인이 모두 이것을 따른다.
 * 적지 않으면 통째로 하나인 것으로 보아, 안의 글을 바꾸지 않고 화면에 보이는 글에서도 뺀다
 */
export interface InlineReading {
  /** `name`과 다른 이름으로 읽히는 토큰 */
  tokens?: readonly string[];
  /** 여러 표기가 한 토큰을 나눠 쓸 때 원문으로 가린다 */
  pattern?: RegExp;
  /** 본문의 글로 보이는 속성. 차례대로 이어진다. `raw`면 적힌 글자가 그대로, `inside`면 앞뒤의 기호를 뺀 안쪽이 보인다 */
  shows?: 'raw' | 'inside' | readonly string[] | ((attributes: Readonly<Record<string, unknown>>) => readonly string[]);
}

/**
 * 편집기의 저장 표기 약속 하나. 기능이 자기 `contribution.ts`에 적는다.
 * 적힌 것이 편집기와 다르면 `test/markdownSyntax.test.ts`가 실패한다
 */
export interface MarkdownSyntax {
  /** 편집기 안에서의 이름. 블록이 아니라 글자로만 있는 표기(`text`)는 겹치지 않는 이름을 붙인다 */
  name: string;
  title: string;
  /** block과 inline은 편집기의 블록과 문장 안의 것, style은 서식, text는 글자 그대로 두고 화면만 꾸미는 것 */
  kind: 'block' | 'inline' | 'style' | 'text';
  /** 사람이 바로 이해할 수 있는 한 줄 요약 */
  summary?: string;
  /** 저장하면 이 모양 그대로 나온다. 적을 수 있는 속성이 모두 들어 있다 */
  example: string;
  attributes?: Readonly<Record<string, SyntaxAttribute>>;
  /** 이 모양도 읽고, 파일에 적혀 있던 그대로 다시 적는다 */
  alternates?: readonly string[];
  /** 원문에서 읽은 블록의 이름이나 다루는 법이 다를 때 */
  block?: BlockReading;
  /** 문장 안에서 읽는 법. 안에 블록이 없는 블록도 `shows`를 적는다 */
  inline?: InlineReading;
  /** 다른 문서나 태그, 주소를 가리키면 */
  refers?: SyntaxReference;
  /** 저장은 되지만 다시 열면 다른 블록이 된다. 그 블록의 이름 */
  reopensAs?: string;
  /** 화면 UI 기준 기능별 저장 상태표 */
  capabilities?: readonly SyntaxCapability[];
  /** 화면에 조작 UI가 켜져 있지만 적을 표기가 없어, 고쳐도 저장하면 사라지는 속성 (정리 대상) */
  unsaved?: readonly string[];
  /** 편집기 스키마에만 남아 있고 화면 UI는 이미 꺼 둔 내부 속성 */
  hiddenProps?: readonly string[];
}

/** 편집기에 자기 블록이 없어 원문 그대로 두는 표준 Markdown */
const STANDARD_BLOCKS: readonly BlockRule[] = [
  { type: 'html', title: 'HTML', holdsBlocks: false, approve: 'whole' },
  // 항목의 자리를 찾지 못해 나누지 않은 목록
  { type: 'list', title: '목록', holdsBlocks: false, approve: 'whole' },
  { type: 'linkDefinition', title: '링크 정의', holdsBlocks: false, approve: 'whole' },
];

/** 등록된 약속에서 읽은 블록의 규칙을 모은다. 여러 약속이 같은 이름으로 읽히면 앞의 것을 쓴다 */
export function blockRules(all: readonly MarkdownSyntax[]): ReadonlyMap<string, BlockRule> {
  const rules = new Map<string, BlockRule>();
  for (const { name, title, kind, block, reopensAs } of all) {
    if (reopensAs || (kind !== 'block' && !block)) continue;
    const { holdsBlocks = false, approve = holdsBlocks ? 'inside' : 'whole', role } = block ?? {};
    const rule: BlockRule = { type: block?.type ?? name, title: block?.title ?? title, holdsBlocks, approve, ...(role && { role }) };
    if (!rules.has(rule.type)) rules.set(rule.type, rule);
  }
  for (const rule of STANDARD_BLOCKS) if (!rules.has(rule.type)) rules.set(rule.type, rule);
  return rules;
}

/** 표준 Markdown 본문 안에서 편집기가 허용하는 인라인·표 HTML 태그 */
const STANDARD_HTML_TAGS = ['table', 'thead', 'tbody', 'tr', 'th', 'td', 'br', 'u', 'sub', 'sup', 'mark', 'span', 'kbd'] as const;

/**
 * 등록된 `MarkdownSyntax` 목록에서 편집기가 아는 `:::` 컨테이너 이름과 `<태그>` 목록을 추출한다.
 * 새 블록 문법을 `contribution.ts`에 등록하면 자동으로 반영된다.
 */
export function extractKnownNotations(all: readonly MarkdownSyntax[]): { containers: readonly string[]; tags: readonly string[] } {
  const containers = new Set<string>();
  const tags = new Set<string>(STANDARD_HTML_TAGS);
  for (const syntax of all) {
    const samples = [syntax.example, ...(syntax.alternates ?? [])];
    for (const sample of samples) {
      for (const match of sample.matchAll(/^:{3,}\s*([\w-]+)/gm)) containers.add(match[1]!);
      for (const match of sample.matchAll(/<\/?([a-z][\w-]*)(?=[\s/>])[^>\n]*>/gi)) tags.add(match[1]!.toLowerCase());
    }
  }
  return { containers: [...containers], tags: [...tags] };
}
