import { annotationKey, type Annotation, type AnnotationDraft, type AnnotationRef, type PageLayout } from '@embedpdf/engine-core/runtime';
import type { Mark, MarkKind, MarkStatus, NewMark } from '../../../contract/pdf';
import type { Region } from '../../../contract/types';
import { toRegion } from '../../../core/region';

const KINDS: Partial<Record<Annotation['subtype'], MarkKind>> = {
  highlight: 'highlight', underline: 'underline', strikeout: 'strikeout', squiggly: 'squiggly',
  text: 'note', square: 'box', 'free-text': 'text', ink: 'ink', redact: 'redaction',
  circle: 'shape', line: 'shape', polygon: 'shape', polyline: 'shape', caret: 'shape', stamp: 'shape',
};
/** 만든 에이전트의 이름을 PDF의 제목(subject) 칸에 남긴다. 작성자 칸은 문서를 연 사람의 것이다 */
const AGENT = 'agent:';
const NOTE_SIZE = 18;
export const DEFAULT_COLORS: Record<NewMark['kind'], string> = {
  highlight: '#ffd83d', underline: '#2f7d6b', strikeout: '#d64545', squiggly: '#e08a1e', note: '#ffd83d', box: '#2f6fde', text: '#1c2430', redaction: '#d64545',
};

export interface MarkRecord {
  mark: Mark;
  annotation: Annotation;
  /** 답글과 상태까지. 지울 때 함께 지운다 */
  family: AnnotationRef[];
}

export const markId = (ref: AnnotationRef) => annotationKey(ref);

type Box = Region;
const boxesOf = (annotation: Annotation): Box[] => {
  const quads = 'quadPoints' in annotation ? annotation.quadPoints : null;
  if (!quads?.length) return [annotation.rect];
  return quads.map((quad) => {
    const corners = [quad.upperLeft, quad.upperRight, quad.lowerLeft, quad.lowerRight];
    const x = Math.min(...corners.map((c) => c.x));
    const y = Math.min(...corners.map((c) => c.y));
    return { x, y, width: Math.max(...corners.map((c) => c.x)) - x, height: Math.max(...corners.map((c) => c.y)) - y };
  });
};

export function readMarks(annotations: readonly Annotation[], pages: readonly PageLayout[]): MarkRecord[] {
  const byId = new Map(annotations.map((annotation) => [markId(annotation.ref), annotation]));
  const pageOf = new Map(pages.map((page) => [page.ref.objectNumber, page]));
  const records = new Map<string, MarkRecord>();
  const children: Annotation[] = [];
  for (const annotation of annotations) {
    const kind = KINDS[annotation.subtype];
    const page = pageOf.get(annotation.page.objectNumber);
    if (!kind || !page) continue;
    if (annotation.reply && annotation.reply.type !== 'group') {
      children.push(annotation);
      continue;
    }
    const id = markId(annotation.ref);
    const agent = annotation.subject?.startsWith(AGENT) ? annotation.subject.slice(AGENT.length) : null;
    const parts = boxesOf(annotation).flatMap((box) => toRegion([box], page.size) ?? []);
    records.set(id, {
      annotation,
      family: [annotation.ref],
      mark: { id, kind, page: page.index + 1, parts, text: annotation.contents ?? '', color: 'color' in annotation ? (annotation.color ?? null) : null, author: annotation.author, agent, status: 'open', replies: [] },
    });
  }
  for (const child of children) {
    // 상태는 앞선 상태에 이어 달리기도 한다. 맨 위 표시까지 올라간다
    let root: Annotation | undefined = child;
    for (let step = 0; root?.reply && step < 50; step += 1) root = byId.get(markId(root.reply.to));
    const record = root && records.get(markId(root.ref));
    if (!record) continue;
    record.family.push(child.ref);
    if (child.subtype === 'text' && child.state) {
      if (child.stateModel === 'review') record.mark.status = (['accepted', 'rejected'] as string[]).includes(child.state) ? (child.state as MarkStatus) : 'open';
    } else {
      const agent = child.subject?.startsWith(AGENT) ? child.subject.slice(AGENT.length) : null;
      record.mark.replies.push({ id: markId(child.ref), author: agent ?? child.author, text: child.contents ?? '' });
    }
  }
  return [...records.values()].sort((a, b) => a.mark.page - b.mark.page || (a.mark.parts[0]?.y ?? 0) - (b.mark.parts[0]?.y ?? 0));
}

const signed = (agent?: string) => (agent ? { subject: AGENT + agent } : {});

/** 한 쪽에 놓을 표시 하나 */
export function draftMark(input: Pick<NewMark, 'kind' | 'text' | 'color'>, regions: readonly Region[], page: PageLayout, agent?: string): AnnotationDraft {
  const { width, height } = page.size;
  const boxes = regions.map((r) => ({ x: r.x * width, y: r.y * height, width: r.width * width, height: r.height * height }));
  const first = boxes[0]!;
  const color = input.color ?? DEFAULT_COLORS[input.kind];
  const common = { contents: input.text ?? '', ...signed(agent) };
  const quadPoints = boxes.map((b) => ({
    upperLeft: { x: b.x, y: b.y }, upperRight: { x: b.x + b.width, y: b.y },
    lowerLeft: { x: b.x, y: b.y + b.height }, lowerRight: { x: b.x + b.width, y: b.y + b.height },
  }));
  switch (input.kind) {
    case 'note': {
      // 글을 가리지 않게 첫 줄 옆의 오른쪽 여백에 둔다
      return { subtype: 'text', icon: 'comment', color, rect: { x: width - NOTE_SIZE * 1.5, y: Math.min(first.y, height - NOTE_SIZE), width: NOTE_SIZE, height: NOTE_SIZE }, ...common };
    }
    case 'box':
      return { subtype: 'square', color, strokeWidth: 2, rect: first, ...common };
    case 'text':
      return { subtype: 'free-text', fontColor: color, fontSize: 12, rect: first, ...common };
    case 'redaction':
      return { subtype: 'redact', color, interiorColor: '#000000', quadPoints, ...common };
    default:
      return { subtype: input.kind, color, quadPoints, ...common };
  }
}

export const draftReply = (to: Annotation, text: string, agent?: string): AnnotationDraft => ({
  subtype: 'text', icon: 'comment', rect: { x: to.rect.x, y: to.rect.y, width: NOTE_SIZE, height: NOTE_SIZE }, contents: text, reply: { to: to.ref }, hidden: true, ...signed(agent),
});
export const draftStatus = (to: Annotation, status: MarkStatus): AnnotationDraft => ({
  subtype: 'text', rect: { x: to.rect.x, y: to.rect.y, width: NOTE_SIZE, height: NOTE_SIZE }, reply: { to: to.ref }, state: status, stateModel: 'review', hidden: true,
});
