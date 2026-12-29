export type InputKind = 'text' | 'longText' | 'choice' | 'date' | 'boolean';
export type TemplateSource = 'builtin' | 'workspace';

export interface TemplateInput {
  id: string;
  label: string;
  type: InputKind;
  required: boolean;
  default: string;
  hint: string;
  options: string[];
}
export interface TemplateFile {
  from: string;
  to: string;
  /** 이 입력값이 있을 때만 만든다 */
  when: string | null;
}
export interface SectionNoteSeed {
  heading: string;
  note: string;
}
export interface Template {
  /** `묶음/틀` */
  id: string;
  title: string;
  description: string;
  version: number;
  tags: string[];
  source: TemplateSource;
  inputs: TemplateInput[];
  files: TemplateFile[];
  criteria: string[];
  sectionNotes: SectionNoteSeed[];
  /** 에이전트가 읽는 작성 지침. 없으면 빈 글 */
  guide: string;
  /** `files`의 from마다 원본 글 */
  sources: Record<string, string>;
}
export interface Kit {
  id: string;
  title: string;
  order: number;
  templates: Template[];
}
export type InputValues = Readonly<Record<string, string>>;
export interface CreatedFile {
  path: string;
  text: string;
}
/** 틀에서 잘못된 곳 */
export interface TemplateProblem {
  path: string;
  message: string;
}
