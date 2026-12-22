/**
 * 블록 하나의 명세. Tiptap의 Extension API가 정하는 자리(addCommands, addKeyboardShortcuts …)대로 나눈다.
 * 페이지는 이것을 표로 보여 주고, 테스트는 example을 실제로 눌러 본다 (test/specExamples.tsx).
 */
export interface Spec {
  /** 이 블록을 정의하는 파일. src부터 적는다 */
  files: string[];
  /** 적지 않은 자리는 페이지에 "없음"으로 나온다 */
  slots: Partial<Record<SlotId, SpecRow[]>>;
}

export interface SpecRow {
  /** 명령, 키, 입력하는 글자, 상태의 이름 */
  name: string;
  /** 언제 */
  when?: string;
  result: string;
  /** [누르기 전, 누르는 키, 누른 뒤]. Markdown으로 적고 |가 커서다. 둘이면 그 사이를 고른 것이다 */
  example?: [before: string, keys: string, after: string];
  /** BlockNote와 다르게 한 것이면 BlockNote는 어떻게 하는지와 다르게 한 까닭 */
  differs?: string;
  /** 아직 없는 것이면 그 까닭 */
  missing?: string;
}

/** 페이지에 나오는 순서. 앞의 것은 Tiptap의 자리, 뒤의 넷은 화면이다 */
export const SLOTS = [
  { id: 'addOptions', title: '설정' },
  { id: 'addStorage', title: '편집기가 떠 있는 동안 기억하는 값' },
  { id: 'addCommands', title: '명령' },
  { id: 'addKeyboardShortcuts', title: '키' },
  { id: 'addInputRules', title: '입력 규칙' },
  { id: 'addPasteRules', title: '붙여 넣기 규칙' },
  { id: 'addDecorations', title: '화면에만 보이는 것' },
  { id: 'addProseMirrorPlugins', title: '플러그인' },
  { id: 'onEvents', title: '이벤트' },
  { id: 'renderMarkdown', title: '저장 표기' },
  { id: 'menus', title: '메뉴' },
  { id: 'blockHandle', title: '블록 왼쪽 버튼' },
  { id: 'css', title: '상태마다의 모양' },
] as const;

export type SlotId = (typeof SLOTS)[number]['id'];
