import { Extension, type AnyExtension, type Editor } from '@tiptap/core';

/** 찾은 문서 하나 */
export interface DocumentItem {
  /** 링크에 적을 문서 이름 */
  target: string;
  /** 목록에 흐리게 보일 위치 */
  detail?: string;
}

/** 가리키는 곳 */
export interface DocumentLocation {
  /** 문서 이름. 빈 글자면 지금 문서 */
  target: string;
  heading?: string | null;
  /** 동기화 블록 원본(`:::syncedSource`)의 id */
  block?: string | null;
}

/** 멘션할 수 있는 사람이나 에이전트 */
export interface MentionItem {
  id: string;
  /** 보일 이름 */
  label: string;
  /** 목록에 흐리게 보일 설명 */
  detail?: string;
}

/**
 * 앱이 편집기에 넣어 주는 기능. 편집기는 파일, 문서 목록, 사용자를 모른다.
 * 모두 선택이다. 넣지 않은 기능은 화면에서 빠지거나 입력한 글자 그대로 쓴다.
 */
export interface EditorServices {
  /** 메뉴와 버튼의 언어. 기본 ko */
  language?: 'ko' | 'en';

  /** 지금 편집하는 문서의 이름. 동기화 블록으로 복사할 때 쓴다 */
  currentDocument?: string;

  /** `[[` 목록 */
  searchDocuments?: (query: string) => Promise<DocumentItem[]>;
  /** 링크를 눌렀을 때 문서를 연다 */
  openDocument?: (location: DocumentLocation) => void;
  /** 문서의 Markdown을 읽는다. 없으면 null. 문서 넣기와 동기화 블록이 쓴다 */
  readDocument?: (target: string) => Promise<string | null>;
  /** 문서가 바뀌면 알려 준다. 그만 받을 때 부를 함수를 돌려준다. 넣은 문서를 새로 고칠 때 쓴다 */
  watchDocument?: (target: string, onChange: () => void) => () => void;
  /** 문서의 Markdown을 저장한다. 동기화 블록을 고쳤을 때 쓴다 */
  writeDocument?: (target: string, markdown: string) => Promise<void>;

  /** `#` 목록 */
  searchTags?: (query: string) => Promise<string[]>;
  /** 태그를 눌렀을 때 */
  openTag?: (tag: string) => void;
  /** `@` 목록의 사람과 에이전트 */
  searchMentions?: (query: string) => Promise<MentionItem[]>;

  /** 붙여 넣거나 고른 파일을 저장하고, Markdown에 적을 경로를 돌려준다 */
  saveFile?: (file: File) => Promise<string>;
  /** Markdown에 적힌 경로를 화면에서 열 수 있는 주소로 바꾼다 */
  resolveFile?: (path: string) => string;
  /** 북마크에 보일 웹 페이지 정보를 읽는다 */
  readBookmark?: (url: string) => Promise<BookmarkInfo>;
}

export interface BookmarkInfo {
  title?: string;
  description?: string;
}

declare module '@tiptap/core' {
  interface Storage {
    services: ServicesStorage;
  }
}

interface ServicesStorage {
  services: EditorServices;
  /** 문서 안에 넣은 문서를 띄울 때 쓸 확장. 너무 깊어지면 null */
  nested: AnyExtension[] | null;
}

/** 앱의 기능을 모든 확장과 화면이 꺼내 쓸 수 있게 들고 있는다 */
export const Services = Extension.create<ServicesStorage, ServicesStorage>({
  name: 'services',
  addOptions: () => ({ services: {}, nested: null }),
  addStorage() {
    return this.options;
  },
});

export const servicesOf = (editor: Editor): EditorServices => editor.storage.services?.services ?? {};
