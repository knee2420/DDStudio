import { z } from 'zod';

const uri = z.string().min(1).describe('작업 공간 기준 파일 경로 또는 웹 주소');
const ratio = z.number().min(0).max(1);

/** 쪽 크기를 1로 본 영역. 확대 배율과 화면 크기가 달라도 같은 자리를 가리킨다. */
export const Region = z
  .object({ x: ratio, y: ratio, width: ratio, height: ratio })
  .refine((r) => r.x + r.width <= 1.0001 && r.y + r.height <= 1.0001, '영역이 쪽 밖으로 나갑니다');
export type Region = z.infer<typeof Region>;

export const Anchor = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('text'), uri, start: z.int().nonnegative(), end: z.int().nonnegative() })
    .refine((a) => a.start <= a.end, { path: ['end'], message: 'end는 start보다 작을 수 없습니다' }),
  z.object({ kind: z.literal('node'), uri, nodeId: z.string().min(1) }),
  z.object({ kind: z.literal('page'), uri, page: z.int().positive(), region: Region.optional() }),
  z.object({ kind: z.literal('cell'), uri, sheet: z.string().optional(), range: z.string().regex(/^[A-Z]+[1-9]\d*(:[A-Z]+[1-9]\d*)?$/) }),
  // 앞뒤 글을 함께 두어 문서가 바뀌어도 인용문으로 다시 찾는다
  z.object({ kind: z.literal('quote'), uri, exact: z.string().min(1), prefix: z.string().optional(), suffix: z.string().optional() }),
  z.object({ kind: z.literal('time'), uri, startMs: z.int().nonnegative(), endMs: z.int().nonnegative().optional() }),
]);
export type Anchor = z.infer<typeof Anchor>;
