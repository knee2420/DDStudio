import type { Region } from './region';

/** 어느 쪽의 어디. page는 1부터 */
export interface PageRegion {
  page: number;
  region: Region;
}

/** 근거 하나. 줄마다 자리가 하나씩이고, 다음 쪽으로 이어지면 page가 바뀐다 */
export interface Evidence {
  quote: string;
  parts: PageRegion[];
}

export type MarkKind = 'highlight' | 'underline' | 'strikeout' | 'squiggly' | 'note' | 'box' | 'text' | 'ink' | 'shape' | 'redaction';
/** 새로 만들 수 있는 표시. ink와 shape는 사용자가 화면에서 그린다 */
export type NewMarkKind = Exclude<MarkKind, 'ink' | 'shape'>;
export type MarkStatus = 'open' | 'accepted' | 'rejected';

export interface MarkReply {
  id: string;
  author: string | null;
  text: string;
}

export interface Mark {
  id: string;
  kind: MarkKind;
  page: number;
  parts: Region[];
  text: string;
  color: string | null;
  author: string | null;
  /** 에이전트가 만들었으면 그 이름 */
  agent: string | null;
  status: MarkStatus;
  replies: MarkReply[];
}

/** quote나 parts 가운데 하나로 자리를 정한다 */
export interface NewMark {
  kind: NewMarkKind;
  quote?: string;
  /** 같은 글이 여러 번 나올 때 가까운 쪽 */
  page?: number;
  parts?: PageRegion[];
  text?: string;
  /** #rrggbb */
  color?: string;
}

export interface PdfInfo {
  title: string | null;
  author: string | null;
  pageCount: number;
  pages: { page: number; label: string | null; width: number; height: number; rotation: number }[];
  /** 글이 없는 쪽. 스캔본이면 글자 인식이 따로 필요하다 */
  pagesWithoutText: number[];
}

export interface PdfOutlineItem {
  title: string;
  depth: number;
  page: number | null;
}

export interface PdfSearchMatch {
  page: number;
  before: string;
  text: string;
  after: string;
  parts: PageRegion[];
}

export interface PdfField {
  name: string;
  label: string;
  kind: 'text' | 'checkbox' | 'radio' | 'combobox' | 'listbox' | 'other';
  value: string | boolean | string[] | null;
  options: string[];
  required: boolean;
  readOnly: boolean;
}

export type EvidenceCheck =
  | { ok: true; evidence: Evidence }
  /** moved: 글은 있지만 적힌 자리와 다르다. missing: 그런 글이 없다. suggestion은 가장 비슷한 원문 */
  | { ok: false; reason: 'moved' | 'missing'; evidence: Evidence | null; suggestion: { page: number; text: string } | null };

/** 쪽의 글을 나눈 것 하나. 마킹과 인용의 바탕이 된다 */
export interface PdfPiece {
  kind: 'sentence' | 'heading' | 'cell';
  text: string;
  /** 줄마다의 자리 */
  regions: Region[];
}

type Changed = { changed: number };

/** 사용자와 에이전트가 함께 쓰는 명령. 이름마다 넣는 것과 돌려받는 것 */
export interface PdfCommands {
  info: { input: object; output: PdfInfo };
  readText: { input: { pages?: number[]; maxChars?: number }; output: { pages: { page: number; text: string }[]; nextPage: number | null } };
  readPieces: { input: { pages: number[] }; output: { pages: { page: number; pieces: PdfPiece[] }[] } };
  outline: { input: object; output: { items: PdfOutlineItem[] } };
  pageImage: { input: { page: number; width?: number }; output: { page: number; width: number; height: number; mimeType: string; bytes: Uint8Array } };
  search: { input: { text: string; regex?: boolean; matchCase?: boolean; wholeWord?: boolean; limit?: number }; output: { matches: PdfSearchMatch[]; more: boolean } };
  locate: { input: { quote: string; page?: number }; output: { evidence: Evidence | null; count: number; suggestion: { page: number; text: string } | null } };
  checkEvidence: { input: { evidence: Evidence }; output: EvidenceCheck };
  listMarks: { input: { pages?: number[] }; output: { marks: Mark[] } };
  addMarks: { input: { marks: NewMark[] }; output: { marks: Mark[] } };
  updateMark: { input: { id: string; text?: string; color?: string }; output: { mark: Mark } };
  removeMarks: { input: { ids: string[] }; output: Changed };
  replyMark: { input: { id: string; text: string }; output: { mark: Mark } };
  reviewMark: { input: { id: string; status: Exclude<MarkStatus, 'open'> }; output: { mark: Mark } };
  listFields: { input: object; output: { fields: PdfField[] } };
  fillFields: { input: { values: Record<string, string | boolean | string[] | null> }; output: { fields: PdfField[] } };
  rotatePages: { input: { pages: number[]; by: 90 | 180 | 270 }; output: Changed };
  /** before 쪽 앞으로 옮긴다. 비우면 맨 뒤 */
  movePages: { input: { pages: number[]; before?: number }; output: Changed };
  deletePages: { input: { pages: number[] }; output: Changed };
  insertBlankPage: { input: { before?: number }; output: Changed };
  insertPdf: { input: { bytes: Uint8Array; before?: number }; output: Changed };
  extractPages: { input: { pages: number[] }; output: { bytes: Uint8Array } };
  applyRedactions: { input: { ids?: string[] }; output: Changed };
  undo: { input: object; output: { done: boolean } };
  redo: { input: object; output: { done: boolean } };
  exportMarks: { input: { ids?: string[] }; output: { json: string } };
  importMarks: { input: { json: string }; output: { added: number; skipped: number } };
  save: { input: object; output: { bytes: Uint8Array } };
}
export type PdfCommandName = keyof PdfCommands;

export type PdfErrorCode = 'invalidInput' | 'notFound' | 'notApproved' | 'notYours' | 'password' | 'broken' | 'failed';

export interface PdfRunOptions {
  /** 에이전트가 부르면 그 이름. 만든 표시에 남고, 위험한 명령은 승인을 거친다 */
  agent?: string;
}

/** 에이전트가 위험한 명령을 부를 때 앱이 사용자에게 묻는다 */
export type ApprovePdfCommand = (request: { command: PdfCommandName; input: unknown; agent: string }) => Promise<boolean>;

export interface PdfSession {
  run<N extends PdfCommandName>(command: N, input: PdfCommands[N]['input'], options?: PdfRunOptions): Promise<PdfCommands[N]['output']>;
}

/** 에이전트에게 도구로 건네는 모양 */
export interface PdfTool {
  name: PdfCommandName;
  description: string;
  /** read: 읽기, write: 되돌릴 수 있는 변경, approve: 사용자 승인이 필요한 변경 */
  access: 'read' | 'write' | 'approve';
  inputSchema: Record<string, unknown>;
  run: (input: unknown) => Promise<unknown>;
}
