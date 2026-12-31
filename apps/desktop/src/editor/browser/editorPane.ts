import type { ReactNode } from 'react';
import type { EditorServices, Measure } from 'editor-blocknote';
import type { Anchor, Uri } from 'contracts';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';
import type { IDocumentWriting } from '../common/documentWriting';
import type { ITextModel } from '../common/textModel';

/** 편집기가 앱에 부탁하는 일. 편집기는 파일과 탭을 모른다 */
export interface EditorHost {
  /** `[[문서]]`, 태그, 그림 */
  services(uri: Uri): EditorServices;
  openLink(target: string, from: Uri): void;
  findLinks(query: string): Promise<{ target: string; label: string; detail?: string }[]>;
  saveFiles(files: File[], document: Uri): Promise<string[]>;
  fileUrl(target: string, from?: Uri | null): string | null;
  /** PDF 첫 쪽의 그림. 바로 쓸 주소로 준다 */
  cover(target: string, from: Uri, width: number): Promise<string>;
  /** 이 문서의 이름을 바꾼다. 못 바꾸면 까닭을 알리고 false */
  rename(uri: Uri, title: string): Promise<boolean>;
  /** 문서 안의 한 자리로 오는 링크를 복사한다 */
  copyAddress(uri: Uri, part: string): Promise<void>;
  onFocusChange(focused: boolean): void;
  /** 편집기의 코드를 처음 불러오는 일을 잰다. 비우면 재지 않는다 */
  measureLoad?<T>(uri: Uri, load: () => Promise<T>): Promise<T>;
  /** 편집기가 안에서 하는 일을 재는 방법. 비우면 재지 않는다 */
  measureFor?(uri: Uri): Measure;
}

/** 편집기마다 갖추는 모양 */
export interface EditorPaneProps {
  model: ITextModel;
  editable: boolean;
  host: EditorHost;
  /** 이 불릿의 안만 보인다. 아웃라인에만 있다 */
  rootId?: string | null;
  /** 편집기가 스스로 할 수 있는 것을 알려 준다 */
  onReady(controls: EditorControls | null): void;
  /** 글이 다시 그려졌을 때 */
  onLayout(): void;
  /** 딸린 그림과 PDF의 크기. 아웃라인에만 있다 */
  fileDisplay?: 'title' | 'small' | 'large';
  /** 설정 저장 등 앱 서비스가 필요한 편집기만 쓴다 */
  services?: ServicesAccessor;
}

/** 이어진 블록들 */
export interface PickedRun {
  ids: readonly string[];
  markdown: string;
  text: string;
  first?: Element;
  last?: Element;
  /** 똑같이 적힌 블록 가운데 몇 번째인지 */
  nth: number;
  /** DOM이나 마크다운 원문 대신 편집기가 직접 만든 기준 자리 */
  anchor?: Anchor;
}
/** 블록을 골라 둘 수 있는 편집기만 */
export interface BlockPicker {
  picked(): readonly string[];
  read(ids: readonly string[]): readonly PickedRun[];
  watch(listener: () => void): () => void;
  clear(): void;
}

export interface EditorControls {
  focus(): void;
  /** 편집기의 찾기 칸 */
  find?(): void;
  /** 쓰는 자리에 글을 넣을 수 있는 편집기만 */
  writing?: IDocumentWriting;
  blocks?: BlockPicker;
  /** 편집기 위에 놓을 것 */
  header?: ReactNode;
}
