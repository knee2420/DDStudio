// 등록표에 적는 것
import { z } from 'zod';
import { MarkShape } from './activity';

/** command 하나의 정보 */
export const CommandInfo = z.object({
  /** 이름 */
  id: z.string(),
  /** 보이는 이름 */
  title: z.string(),
  /** 에이전트에게 하는 설명 */
  description: z.string(),
  /** 받는 값 */
  inputSchema: z.record(z.string(), z.unknown()),
  /** 돌려주는 값의 모양 */
  outputSchema: z.record(z.string(), z.unknown()),
  /** 부를 수 있는 쪽 */
  callers: z.array(z.enum(['user', 'agent'])),
  /** 읽기, 기록하기, 문서 고치기, 웹 */
  access: z.enum(['read', 'record', 'edit', 'web']),
  /** 뒤로 넘길 수 있는지 */
  long: z.boolean(),
  /** 쓸 수 있는 때 */
  when: z.string().nullable().default(null),
  /** 띄울 말. 하는 중과 끝. 없으면 등록되지 않는다 */
  say: z.record(z.string(), z.string()),
});
export type CommandInfo = z.infer<typeof CommandInfo>;

/** 편집기 하나 */
export const EditorInfo = z.object({
  /** 번호 */
  id: z.string(),
  /** 이름 */
  title: z.string(),
  /** 여는 파일 */
  extensions: z.array(z.string()),
  /** 할 수 있는 일 */
  can: z.array(z.enum(['read', 'find', 'edit', 'mark', 'capture', 'footnote', 'suggest'])),
  /** 받을 수 있는 할 일의 종류 */
  operations: z.array(z.string()),
  /** 쓸 수 있는 자리의 종류 */
  anchors: z.array(z.string()),
  /** 그릴 수 있는 모양. 못 그리는 것은 이름표로 보인다 */
  shapes: z.array(MarkShape),
});
export type EditorInfo = z.infer<typeof EditorInfo>;

/** 자료 형식 하나 */
export const FormatInfo = z.object({
  /** pdf, image, web, hwp */
  id: z.string(),
  /** 파일 이름의 끝 */
  extensions: z.array(z.string()),
  /** 자리를 적는 법 */
  anchor: z.string(),
  /** 열기, 조각내기, 다시 찾기, 찍기, 그리기 */
  can: z.array(z.enum(['open', 'pieces', 'locate', 'capture', 'draw'])),
});
export type FormatInfo = z.infer<typeof FormatInfo>;

/** 견주는 방법 하나 */
export const CompareMethod = z.object({
  /** 번호 */
  id: z.string(),
  /** 이름 */
  title: z.string(),
  /** 무엇이 있어야 하는지 */
  needs: z.array(z.string()),
  /** 돌려줄 수의 이름 */
  counts: z.array(z.string()),
  /** 보일 모습 */
  show: z.string(),
});
export type CompareMethod = z.infer<typeof CompareMethod>;

/** 번들 하나 */
export const BundleInfo = z.object({
  /** 번호 */
  id: z.string(),
  /** 이름 */
  title: z.string(),
  /** 버전 */
  version: z.string(),
  /** 문서의 틀 */
  templates: z.array(z.string()),
  /** 에이전트에게 줄 설명 */
  guides: z.array(z.string()),
  /** 쓰는 command */
  uses: z.array(z.string()),
});
export type BundleInfo = z.infer<typeof BundleInfo>;
