export interface RenderSource {
  /** 바뀌면 다시 연다. 같은 파일이라도 내용이 바뀌면 다른 값을 준다 */
  id: string;
  name: string;
  mime?: string;
  bytes: Uint8Array;
}

/** 쪽 크기를 1로 본 영역. 확대와 상관없이 같은 자리다. contracts의 Region과 같은 모양 */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RenderMarker {
  id: string;
  kind: 'evidence' | 'search' | 'change' | 'warning' | 'highlight';
  /** 1부터 */
  page: number;
  region: Region;
  label?: string;
}

/** 사용자가 고른 글. 문서에 #p3처럼 인용할 때 쓴다 */
export interface PickedText {
  page: number;
  region: Region;
  text: string;
}

export interface ProviderInfo {
  id: string;
  mimes: readonly string[];
  /** 점 없이 소문자 */
  extensions: readonly string[];
}

export interface ViewProps {
  source: RenderSource;
  markers: readonly RenderMarker[];
  /** 이 쪽으로 옮긴다. 같은 쪽으로 다시 옮기려면 새 객체를 준다 */
  target?: { page: number } | null;
  onPageChange?: (page: number, pageCount: number) => void;
  onMarkerClick?: (marker: RenderMarker) => void;
  onPickText?: (picked: PickedText) => void;
  onError: (message: string) => void;
}
