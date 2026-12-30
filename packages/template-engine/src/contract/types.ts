export type InputKind = 'text' | 'longText' | 'choice' | 'date' | 'boolean';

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
/** 틀 하나. 작성 지침이나 기준 같은 것은 앱이 칸을 더한다 */
export interface Template {
  /** `묶음/틀` */
  id: string;
  title: string;
  description: string;
  version: number;
  tags: string[];
  inputs: TemplateInput[];
  files: TemplateFile[];
  /** `files`의 from마다 원본 글 */
  sources: Record<string, string>;
}
export interface Kit<T extends Template = Template> {
  id: string;
  title: string;
  order: number;
  templates: T[];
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
