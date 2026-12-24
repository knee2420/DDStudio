import { z } from 'zod';
import type { PdfCommandName, PdfCommands } from '../../../contract/pdf';

const page = z.int().positive().describe('쪽 번호. 1부터');
const pages = z.array(page).min(1);
const ratio = z.number().min(0).max(1);
const region = z.strictObject({ x: ratio, y: ratio, width: ratio, height: ratio }).describe('쪽 크기를 1로 본 자리. 왼쪽 위가 0,0');
const parts = z.array(z.strictObject({ page, region })).min(1);
const evidence = z.strictObject({ quote: z.string().min(1), parts: z.array(z.strictObject({ page, region })) });
const color = z.string().regex(/^#[0-9a-f]{6}$/i).describe('#rrggbb');
const id = z.string().min(1).describe('listMarks가 준 표시 id');
const before = page.optional().describe('이 쪽 앞에 놓는다. 비우면 맨 뒤');
const kind = z.enum(['highlight', 'underline', 'strikeout', 'squiggly', 'note', 'box', 'text', 'redaction']);
const newMark = z
  .strictObject({
    kind: kind.describe('redaction은 가릴 후보만 표시한다. 실제로 지우려면 applyRedactions'),
    quote: z.string().min(1).optional().describe('표시할 원문을 그대로. 자리는 알아서 찾는다'),
    page: page.optional().describe('같은 글이 여러 번 나올 때 가까운 쪽'),
    parts: parts.optional().describe('자리를 이미 알 때. quote 대신 쓴다'),
    text: z.string().optional().describe('메모나 이유'),
    color: color.optional(),
  })
  .refine((mark) => (mark.quote === undefined) !== (mark.parts === undefined), 'quote와 parts 가운데 하나만 넣어 주세요');

interface CommandSpec<N extends PdfCommandName> {
  access: 'read' | 'write' | 'approve';
  /** 바이트를 주고받아 앱만 부르는 명령은 에이전트 도구에서 뺀다 */
  appOnly?: true;
  description: string;
  input: z.ZodType<PdfCommands[N]['input']>;
}
const none = z.strictObject({});

export const COMMANDS: { [N in PdfCommandName]: CommandSpec<N> } = {
  info: { access: 'read', description: 'PDF의 제목, 쪽 수, 쪽 크기, 글이 없는(스캔한) 쪽을 알려 준다', input: none },
  readText: { access: 'read', description: '쪽별 글을 읽는다. 길면 나눠 주고 이어 읽을 쪽을 nextPage로 알려 준다', input: z.strictObject({ pages: pages.optional(), maxChars: z.int().min(100).max(200_000).optional() }) },
  readPieces: { access: 'read', description: '쪽의 글을 문장, 제목, 표의 칸으로 나눠 자리와 함께 준다', input: z.strictObject({ pages: pages.max(200) }) },
  outline: { access: 'read', description: 'PDF의 목차와 각 항목의 쪽', input: none },
  pageImage: { access: 'read', description: '쪽을 그림으로 받는다. 표, 차트, 스캔본을 눈으로 볼 때', input: z.strictObject({ page, width: z.int().min(100).max(4000).optional() }) },
  search: { access: 'read', description: '문서 전체에서 글을 찾아 쪽, 앞뒤 글, 자리를 준다', input: z.strictObject({ text: z.string().min(1), regex: z.boolean().optional(), matchCase: z.boolean().optional(), wholeWord: z.boolean().optional(), limit: z.int().min(1).max(1000).optional() }) },
  locate: { access: 'read', description: '인용문이 있는 정확한 자리를 찾아 근거를 만든다. 줄바꿈이나 쪽이 갈려도 찾는다. 없으면 가장 비슷한 원문을 준다', input: z.strictObject({ quote: z.string().min(1), page: page.optional() }) },
  checkEvidence: { access: 'read', description: '근거의 글과 자리가 원문과 맞는지 검사한다. 주장을 뒷받침하는지는 판단하지 않는다', input: z.strictObject({ evidence }) },
  listMarks: { access: 'read', description: '형광펜, 메모, 가리기 후보 같은 표시를 답글, 검토 상태와 함께 준다', input: z.strictObject({ pages: pages.optional() }) },
  addMarks: { access: 'write', description: '표시를 한꺼번에 단다. 하나라도 자리를 못 찾으면 아무것도 달지 않는다', input: z.strictObject({ marks: z.array(newMark).min(1).max(500) }) },
  updateMark: { access: 'write', description: '표시의 메모나 색을 바꾼다. 에이전트는 자기 표시만', input: z.strictObject({ id, text: z.string().optional(), color: color.optional() }) },
  removeMarks: { access: 'write', description: '표시를 지운다. 에이전트는 자기 표시만', input: z.strictObject({ ids: z.array(id).min(1) }) },
  replyMark: { access: 'write', description: '표시에 답글을 단다', input: z.strictObject({ id, text: z.string().min(1) }) },
  reviewMark: { access: 'write', appOnly: true, description: '사용자가 표시를 수락하거나 거절한다', input: z.strictObject({ id, status: z.enum(['accepted', 'rejected']) }) },
  listFields: { access: 'read', description: '양식 칸의 이름, 값, 고를 수 있는 값', input: none },
  fillFields: { access: 'write', description: '양식 칸을 이름으로 채운다. 하나라도 잘못되면 아무것도 채우지 않는다', input: z.strictObject({ values: z.record(z.string(), z.union([z.string(), z.boolean(), z.array(z.string()), z.null()])) }) },
  rotatePages: { access: 'write', description: '쪽을 시계 방향으로 돌린다', input: z.strictObject({ pages, by: z.union([z.literal(90), z.literal(180), z.literal(270)]) }) },
  movePages: { access: 'write', description: '쪽을 옮긴다', input: z.strictObject({ pages, before }) },
  deletePages: { access: 'approve', description: '쪽을 지운다. 사용자 승인이 필요하다', input: z.strictObject({ pages }) },
  insertBlankPage: { access: 'write', description: '빈 쪽을 넣는다', input: z.strictObject({ before }) },
  insertPdf: { access: 'write', appOnly: true, description: '다른 PDF의 모든 쪽을 넣는다', input: z.strictObject({ bytes: z.instanceof(Uint8Array), before }) },
  extractPages: { access: 'read', appOnly: true, description: '고른 쪽만 새 PDF로 뽑는다', input: z.strictObject({ pages }) },
  applyRedactions: { access: 'approve', description: '가리기 후보의 글과 그림을 영구히 지운다. 되돌릴 수 없고 사용자 승인이 필요하다', input: z.strictObject({ ids: z.array(id).min(1).optional() }) },
  undo: { access: 'write', appOnly: true, description: '마지막 변경을 되돌린다', input: none },
  redo: { access: 'write', appOnly: true, description: '되돌린 변경을 다시 한다', input: none },
  exportMarks: { access: 'read', appOnly: true, description: '표시만 따로 뽑는다. 원본 PDF는 그대로 두고 따로 저장할 때', input: z.strictObject({ ids: z.array(id).optional() }) },
  importMarks: { access: 'write', appOnly: true, description: '따로 저장한 표시를 다시 얹는다. 이미 있는 것은 건너뛴다', input: z.strictObject({ json: z.string() }) },
  save: { access: 'read', appOnly: true, description: '지금까지의 변경을 담은 PDF 바이트', input: none },
};
