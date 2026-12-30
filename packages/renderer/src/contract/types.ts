import type { ApprovePdfCommand, Evidence, PdfSession } from './pdf';
import type { Region } from './region';

export type { Region };

export interface RenderSource {
  /** 바뀌면 다시 연다. 같은 파일이라도 내용이 바뀌면 다른 값을 준다 */
  id: string;
  name: string;
  mime?: string;
  /** 웹에서 가져온 것이면 원래 주소 */
  url?: string;
  bytes: Uint8Array;
}

export interface RenderMarker {
  id: string;
  kind: 'evidence' | 'search' | 'change' | 'warning' | 'highlight';
  /** 1부터 */
  page: number;
  region: Region;
  label?: string;
  /** 색의 느낌. 주지 않으면 kind가 정한다 */
  tone?: 'info' | 'success' | 'warning' | 'danger' | 'muted';
  /** 모양. 주지 않으면 네모 바탕 */
  shape?: 'highlight' | 'underline' | 'box' | 'strike' | 'bar' | 'badge' | 'blank' | 'dim';
  /** 같은 근거의 여러 줄을 묶는 이름 */
  group?: string;
  /** 다음 쪽으로 이어지면 그 쪽 */
  continuesOn?: number;
}

/** 문장으로 자리를 찾는 표시. 웹처럼 쪽이 없고 너비에 따라 줄이 바뀌는 형식에서 쓴다 */
export interface QuoteMarker extends Pick<RenderMarker, 'id' | 'kind' | 'label' | 'tone' | 'shape'> {
  quote: string;
}
/** exact: 그대로 있음, close: 비슷한 자리만 있음(표시하지 않음), none: 없음 */
export type QuoteFound = 'exact' | 'close' | 'none';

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

export interface RendererTarget {
  /** 쪽이 없는 형식이면 1 */
  page: number;
  region?: Region;
  /** 이 문장이 있는 곳으로 */
  quote?: string;
}

export interface ViewProps {
  source: RenderSource;
  markers: readonly RenderMarker[];
  quotes?: readonly QuoteMarker[];
  /** quotes를 원문에서 찾은 결과. id마다 하나 */
  onQuotesFound?: (found: Readonly<Record<string, QuoteFound>>) => void;
  /** 이 쪽, 이 자리로 옮긴다. 같은 곳으로 다시 옮기려면 새 객체를 준다 */
  target?: RendererTarget | null;
  /** 강조할 표시의 id나 group */
  activeMarker?: string | null;
  onPageChange?: (page: number, pageCount: number) => void;
  onMarkerClick?: (marker: RenderMarker) => void;
  /** 페이지 안의 링크나 원래 주소를 눌렀을 때. 보기 안에서는 옮겨 가지 않는다 */
  onOpenLink?: (url: string) => void;
  onPickText?: (picked: PickedText) => void;
  /** 고른 글을 근거로 인용한다. 주면 고른 글 옆에 인용 단추가 나온다 */
  onCite?: (evidence: Evidence) => void;
  /** 저장 단추를 눌렀을 때. 일부 쪽만 뽑으면 part가 온다. 파일에 쓰는 일은 앱이 한다 */
  onSave?: (bytes: Uint8Array, part?: { pages: number[] }) => void;
  /** 고치는 도구와 옆 패널을 보일지. 기본은 읽기만 */
  editable?: boolean;
  /** 사용자가 만든 표시에 적을 이름 */
  author?: string;
  /** 에이전트의 위험한 명령을 허락할지 묻는다. 없으면 모두 거절 */
  approve?: ApprovePdfCommand;
  /** PDF가 열리면 명령을 부를 수 있는 창구를, 닫히면 null을 준다 */
  onSession?: (session: PdfSession | null) => void;
  onError: (message: string) => void;
}
