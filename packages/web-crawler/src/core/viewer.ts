/** 열어 둔 페이지. 사람의 화면에는 보이지 않는다 */
export interface ViewedPage {
  pageId: string;
  url: string;
  title: string;
  /** 서버가 답한 번호 */
  status: number;
  /** 보고 있는 화면의 크기와 페이지 전체의 높이 */
  width: number;
  viewHeight: number;
  height: number;
  /** 사용자의 로그인으로 보고 있는지. 사람에게 넘겼다가 돌려받은 것도 그렇다 */
  signedIn: boolean;
}

export interface PageShot {
  /** 페이지의 맨 위에서부터 */
  top: number;
  width: number;
  height: number;
  /** png */
  bytes: Uint8Array;
}
export interface PageShots {
  page: ViewedPage;
  shots: PageShot[];
  /** 아직 찍지 않은 아래쪽의 높이 */
  left: number;
}

/** 얼마나 쓰였는지. share는 백분율 */
export interface StyleUse {
  value: string;
  share: number;
}
export interface PageLook {
  page: ViewedPage;
  description: string;
  language: string;
  headings: { level: number; text: string }[];
  /** 화면을 나누는 큰 덩어리. 위에서부터 */
  sections: { kind: string; heading: string; selector: string; layout: string; top: number; left: number; width: number; height: number }[];
  /** 세 번 넘게 되풀이되는 부품 */
  parts: { name: string; count: number; selector: string; sample: string; width: number; height: number; style: string }[];
  controls: { role: string; name: string; selector: string; href: string | null }[];
  textColors: StyleUse[];
  backgrounds: StyleUse[];
  borders: StyleUse[];
  fonts: StyleUse[];
  spacing: StyleUse[];
  radii: StyleUse[];
  shadows: StyleUse[];
  /** `:root`에 적어 둔 CSS 변수 */
  variables: { name: string; value: string }[];
  /** 화면 폭에 따라 달라지는 자리 */
  breakpoints: string[];
  counts: { elements: number; links: number; controls: number; images: number; frames: number };
  /** 너무 커서 앞부분만 봤는지 */
  cut: boolean;
}

export interface PageHtml {
  page: ViewedPage;
  selector: string;
  /** 고른 말에 맞는 것이 몇 개인지. 읽은 것은 첫째다 */
  matches: number;
  html: string;
  cut: boolean;
  /** 화면에 그려질 때 쓰인 값 */
  style: Record<string, string>;
}

/** 누르거나 적을 곳. 그냥 해도 되는지는 페이지의 말이 아니라 하는 일을 보고 정한다 */
export interface ActTarget {
  /** 그냥 한다 / 글을 적는다 / 할 때마다 묻는다 / 사람만 한다 */
  risk: 'free' | 'type' | 'ask' | 'never';
  why: string;
  role: string;
  name: string;
}
export const PRESS_KEYS = ['Enter', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'] as const;
export type PressKey = (typeof PRESS_KEYS)[number];
export type PageAct =
  | { kind: 'click' | 'hover'; selector: string }
  /** 있던 글을 지우고 적는다 */
  | { kind: 'type'; selector: string; text: string }
  | { kind: 'select'; selector: string; text: string }
  | { kind: 'press'; key: PressKey; selector?: string }
  | { kind: 'goto'; url: string }
  | { kind: 'back' };
export interface PageActed {
  page: ViewedPage;
  target: ActTarget | null;
  /** 다른 주소로 옮겨 갔는지 */
  moved: boolean;
}

/** 에이전트가 방금 손댔거나 허락을 기다리는 곳 */
export interface PageTouch {
  kind: 'click' | 'hover' | 'type' | 'select' | 'press';
  /** 그것의 이름. 키면 키의 이름 */
  name: string;
  /** 사람의 허락을 기다리는 중인지 */
  waiting: boolean;
  /** 보고 있는 화면 안의 자리. 다른 주소로 옮겨 갔거나 자리가 없으면 null */
  at: { x: number; y: number } | null;
}
/** 옆에서 들여다본 지금의 모습 */
export interface PageGlimpse {
  pageId: string;
  url: string;
  title: string;
  signedIn: boolean;
  /** 사람에게 넘겨 둔 동안에는 찍지 않는다 */
  held: boolean;
  /** 마지막으로 일을 시작한 때 */
  usedAt: number;
  /** 보고 있는 화면의 크기. touch.at과 같은 단위 */
  width: number;
  viewHeight: number;
  touch: PageTouch | null;
  /** jpeg. 부탁하지 않았거나 지금 찍을 수 없으면 null */
  image: Uint8Array | null;
}

export interface PageFile {
  path: string;
  url: string;
  type: string;
  bytes: Uint8Array;
}
export interface SavedPageFiles {
  page: ViewedPage;
  files: PageFile[];
  failed: { url: string; why: string }[];
}

export interface OpenPageOptions {
  signal: AbortSignal;
  /** 화면의 폭. 기본 1280 */
  width?: number;
  /** 사람이 직접 준 안쪽 주소면 그 서버만 연다. 다른 안쪽 주소는 그대로 막는다 */
  inside?: boolean;
  /** 다른 주소로 옮겨 갈 때마다 부른다. 던지면 가지 않는다 */
  allow?: (url: string) => Promise<void>;
  /** 사용자가 로그인해 둔 저장소로 연다. 은행이나 결제 사이트는 열지 않는다 */
  signedIn?: boolean;
  /** 로그인 화면이나 로봇 확인이 떠도 닫지 않는다. 곧 사람에게 넘길 때 */
  forHuman?: boolean;
  /** 창이 생기고 닫힐 때. 다 열리기 전부터 들여다볼 수 있게 한다 */
  onState?: (pageId: string, isOpen: boolean) => void;
}

/** 사람을 방해하지 않고 페이지를 연 채로 살펴본다. 따로 말하지 않으면 로그인하지 않은 전용 저장소를 쓴다 */
export interface PageViewer {
  /** 사이트가 막거나 로그인하라고 하면 `CrawlError`. 돌아가지 않는다 */
  open: (url: string, options: OpenPageOptions) => Promise<ViewedPage>;
  /** 화면 단위로 내려가며 찍는다. selector를 주면 그 자리만 */
  shoot: (pageId: string, options: { signal: AbortSignal; width?: number; /** null이면 지금 있는 높이 */ from?: number | null; screens?: number; selector?: string }) => Promise<PageShots>;
  look: (pageId: string, options: { signal: AbortSignal; width?: number }) => Promise<PageLook>;
  html: (pageId: string, options: { signal: AbortSignal; selector: string; maxChars?: number }) => Promise<PageHtml>;
  /** 누르고 적는다. `type`과 `ask`면 approve를 부르고, 던지면 하지 않는다. `never`면 `action_denied` */
  act: (pageId: string, act: PageAct, options: { signal: AbortSignal; approve: (target: ActTarget, page: ViewedPage) => Promise<void> }) => Promise<PageActed>;
  /** 사람에게 창을 보인다. 돌려받을 때까지 다른 일은 하지 못한다. 사람이 창을 닫으면 보이지 않을 뿐 남아 있다 */
  handOver: (pageId: string) => Promise<ViewedPage>;
  /** 다시 숨기고, 사람이 두고 간 그대로 이어서 본다 */
  takeBack: (pageId: string, options: { signal: AbortSignal }) => Promise<ViewedPage>;
  pdf: (pageId: string, options: { signal: AbortSignal }) => Promise<{ page: ViewedPage; bytes: Uint8Array }>;
  /** urls를 주면 그 파일만, 아니면 지금 모습 그대로 열리는 묶음. 실행되는 파일과 스크립트는 받지 않는다 */
  files: (pageId: string, options: { signal: AbortSignal; urls?: readonly string[] }) => Promise<SavedPageFiles>;
  /** 하는 일을 멈추거나 기다리게 하지 않고 지금 모습을 본다. 닫힐 때를 늦추지도 않는다. 없는 페이지면 null */
  peek: (pageId: string, options: { /** 그림의 폭. 0이면 찍지 않는다 */ imageWidth: number }) => Promise<PageGlimpse | null>;
  close: (pageId: string) => Promise<void>;
  closeAll: () => Promise<void>;
}
