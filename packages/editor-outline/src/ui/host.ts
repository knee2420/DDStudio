import type { DroppedItem } from '../session';
import type { FileDisplay, NodeId } from '../core';

/** `[[` 를 쳤을 때 고를 수 있는 문서 하나 */
export interface LinkSuggestion {
  /** `[[…]]` 안에 들어갈 글자 */
  target: string;
  label: string;
  /** 이름 옆에 흐리게 보일 것 (폴더 등) */
  detail?: string;
}

/** 표시 크기를 고를 수 있는 파일 종류 */
export type FileKindId = 'image' | 'pdf';

/** 불릿에 딸린 파일을 다루는 능력. 파일이 어디에 있고 어떻게 여는지는 앱만 안다. */
export interface OutlineFileHost {
  /** 화면에 그릴 수 있는 주소(`<img src>` 등). 파일을 찾지 못하면 null */
  resolveUrl: (target: string) => string | null;
  open: (target: string, options?: Record<string, unknown>) => void;
  /** 붙일 파일을 사용자가 고르게 한다. 고르지 않으면 null */
  pick: () => Promise<string | null>;
  /** 끌어다 놓거나 붙여 넣은 파일을 보관하고 그 주소들을 돌려준다. */
  importFiles: (files: File[]) => Promise<string[]>;
  /** 표지 그림의 주소 (PDF 첫 쪽 등). 만들 수 없으면 null */
  thumbnail?: (target: string, width: number) => Promise<string | null>;
  /** 종류별 표시 크기. 적지 않으면 작게 */
  display?: Partial<Record<FileKindId, FileDisplay>>;
}

/** 앱 안에서 끌어온 것(파일 탐색기의 문서 등)을 불릿으로 받는 방법 */
export interface OutlineDropHost {
  /** 끌고 있는 동안에는 내용을 읽을 수 없으므로 종류 이름만 보고 정한다. */
  accepts: (types: readonly string[]) => boolean;
  read: (data: DataTransfer) => DroppedItem[] | Promise<DroppedItem[]>;
}

export interface OutlineMenuItem {
  label: string;
  run: () => void;
}

/** 편집 화면이 앱에 부탁하는 일. 모두 선택이며, 주지 않은 것은 화면에서 빠진다. */
export interface OutlineHost {
  /** `[[문서]]` 의 이름, `#태그`, 웹 주소를 눌렀을 때 */
  openLink?: (target: string) => void;
  /** 링크나 딸린 파일에 마우스를 올렸을 때. 미리보기를 띄울지는 앱이 정한다. */
  hoverLink?: (target: string, anchor: HTMLElement, event: MouseEvent) => void;
  findLinks?: (query: string) => LinkSuggestion[] | Promise<LinkSuggestion[]>;
  /** 이 불릿으로 곧장 들어오는 주소를 복사한다. */
  copyNodeLink?: (nodeId: NodeId) => void | Promise<void>;
  /** 고른 불릿을 Markdown 목록 파일로 내보낸다. */
  exportText?: (fileName: string, text: string) => void | Promise<void>;
  /** 불릿 메뉴에 더할 항목. 메뉴를 열 때마다 묻는다. */
  menuItems?: (nodeIds: NodeId[]) => OutlineMenuItem[];
  /** 고른 불릿을 밖으로 끌어 갈 때 앱 고유의 전송 형식을 더한다. */
  writeDrag?: (ids: NodeId[], data: DataTransfer) => void;
  /** 다른 화면으로 초점이 옮겨 갈 때 불릿 선택을 그대로 둘지 */
  shouldKeepSelection?: (target: EventTarget | null) => boolean;
  files?: OutlineFileHost;
  drops?: OutlineDropHost;
  /** 위의 일이 실패했을 때. 주지 않으면 콘솔에 적는다. */
  onError?: (error: unknown) => void;
}
