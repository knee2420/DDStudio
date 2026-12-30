/** 저장 표기에 적는 속성 하나 */
export interface SyntaxAttribute {
  /** 없으면 뜻이 없는 것 */
  required?: true;
  /** 정해진 값. 없으면 아무 글이나 */
  values?: readonly string[];
  note?: string;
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
  /** 저장은 되지만 다시 열면 다른 블록이 된다. 그 블록의 이름 */
  reopensAs?: string;
  /** 화면 UI 기준 기능별 저장 상태표 */
  capabilities?: readonly SyntaxCapability[];
  /** 화면에 조작 UI가 켜져 있지만 적을 표기가 없어, 고쳐도 저장하면 사라지는 속성 (정리 대상) */
  unsaved?: readonly string[];
  /** 편집기 스키마에만 남아 있고 화면 UI는 이미 꺼 둔 내부 속성 */
  hiddenProps?: readonly string[];
}
