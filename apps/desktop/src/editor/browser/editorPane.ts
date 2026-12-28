import type { ReactNode } from 'react';
import type { EditorServices, Measure } from 'editor-blocknote';
import type { Uri } from 'contracts';
import type { ITextModel } from '../common/textModel';

/** 편집기가 앱에 부탁하는 일. 편집기는 파일과 탭을 모른다 */
export interface EditorHost {
  /** `[[문서]]`, 태그, 그림 */
  services(uri: Uri): EditorServices;
  openLink(target: string, from: Uri): void;
  findLinks(query: string): Promise<{ target: string; label: string; detail?: string }[]>;
  saveFiles(files: File[], document: Uri): Promise<string[]>;
  fileUrl(target: string, from?: Uri | null): string | null;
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
  /** 편집기가 스스로 할 수 있는 것을 알려 준다 */
  onReady(controls: EditorControls | null): void;
  /** 글이 다시 그려졌을 때 */
  onLayout(): void;
}

export interface EditorControls {
  focus(): void;
  /** 편집기의 찾기 칸 */
  find?(): void;
  /** 편집기 위에 놓을 것 */
  header?: ReactNode;
}
