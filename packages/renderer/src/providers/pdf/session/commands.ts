import {
  charRangeForTextOffsets, EngineError, EngineErrorCode, pageRefsEqual,
  type Annotation, type ChangeOp, type DocumentHandle, type FormField, type FormFieldValue, type PageLayout, type PagePosition, type PageTextSnapshot, type TextLayout,
} from '@embedpdf/engine-core/runtime';
import { z } from 'zod';
import type { ApprovePdfCommand, Evidence, Mark, NewMark, PageRegion, PdfCommandName, PdfCommands, PdfField, PdfSession } from '../../../contract/pdf';
import { overlap } from '../../../core/evidence';
import { splitPieces, type TextLine } from '../../../core/pieces';
import { findQuote, type QuotePart } from '../../../core/quote';
import { toRegion } from '../../../core/region';
import { decodeMarks, encodeMarks } from './bundle';
import { PdfError } from './error';
import { draftMark, draftReply, draftStatus, readMarks, type MarkRecord } from './marks';
import { COMMANDS } from './schemas';
import type { PdfWriter } from './writer';

interface PageText {
  snapshot: PageTextSnapshot;
  layout: TextLayout;
}
type Handlers = { [N in PdfCommandName]: (input: PdfCommands[N]['input'], agent?: string) => Promise<PdfCommands[N]['output']> };

export interface PdfSessionOptions {
  doc: DocumentHandle;
  writer: PdfWriter;
  approve?: ApprovePdfCommand;
}

export function createPdfSession({ doc, writer, approve }: PdfSessionOptions): PdfSession {
  const texts = new Map<number, Promise<PageText>>();
  let hidden = false; // 글을 영구히 지운 적이 있으면, 저장할 때 옛 내용이 남지 않게 새로 쓴다
  doc.events.subscribe((event) => {
    if (event.type.startsWith('redaction.') || event.type === 'pages.flattened' || event.type === 'document.versioned') texts.clear();
    if (event.type === 'redaction.applied') hidden = true;
  });

  const listPages = async () => (await doc.pages.list()).pages;
  const pick = (all: readonly PageLayout[], numbers: readonly number[]) =>
    [...new Set(numbers)].map((number) => {
      const page = all[number - 1];
      if (!page) throw new PdfError('invalidInput', `${number}쪽이 없습니다. 모두 ${all.length}쪽입니다`);
      return page;
    });
  const textOf = (page: PageLayout): Promise<PageText> => {
    const key = page.ref.objectNumber;
    let text = texts.get(key);
    if (!text) {
      const handle = doc.page(page.ref).text;
      text = Promise.all([handle.get(), handle.layout()]).then(([snapshot, layout]) => ({ snapshot, layout }));
      text.catch(() => texts.delete(key));
      texts.set(key, text);
    }
    return text;
  };
  const positionOf = (all: readonly PageLayout[], before?: number): PagePosition => (before === undefined ? 'end' : { before: pick(all, [before])[0]!.ref });

  // 자리 찾기

  const evidenceOf = (quoted: readonly QuotePart[], pages: readonly PageLayout[], loaded: readonly PageText[]): Evidence => {
    const parts: PageRegion[] = [];
    const quotes: string[] = [];
    for (const { index, start, end } of quoted) {
      const { snapshot, layout } = loaded[index]!;
      quotes.push(snapshot.text.slice(start, end));
      for (const line of layout.segments(charRangeForTextOffsets(snapshot, { start, count: end - start }))) {
        const region = toRegion([line.rect], pages[index]!.size);
        if (region) parts.push({ page: index + 1, region });
      }
    }
    return { quote: quotes.join('\n'), parts };
  };
  const locateAll = async (quote: string) => {
    const pages = await listPages();
    const loaded = await Promise.all(pages.map(textOf));
    const { matches, closest } = findQuote(loaded.map((text) => text.snapshot.text), quote);
    const suggestion = closest && closest[0] ? { page: closest[0].index + 1, text: evidenceOf(closest, pages, loaded).quote } : null;
    return { found: matches.map((match) => evidenceOf(match, pages, loaded)), suggestion };
  };
  const nearest = (found: readonly Evidence[], page?: number) =>
    page === undefined ? found[0] : [...found].sort((a, b) => Math.abs(a.parts[0]!.page - page) - Math.abs(b.parts[0]!.page - page))[0];

  // 표시

  const loadMarks = async (): Promise<MarkRecord[]> => readMarks((await doc.annotations.list()).annotations, await listPages());
  const recordOf = async (id: string, agent?: string): Promise<MarkRecord> => {
    const record = (await loadMarks()).find(({ mark }) => mark.id === id);
    if (!record) throw new PdfError('notFound', `표시 ${id}이(가) 없습니다`);
    if (agent && record.mark.agent !== agent) throw new PdfError('notYours', '에이전트는 자기가 만든 표시만 바꿀 수 있습니다');
    return record;
  };
  const markOf = async (id: string): Promise<Mark> => (await recordOf(id)).mark;
  const place = async (mark: NewMark, index: number): Promise<PageRegion[]> => {
    if (mark.parts) return mark.parts;
    const { found, suggestion } = await locateAll(mark.quote!);
    const evidence = nearest(found, mark.page);
    if (evidence?.parts.length) return evidence.parts;
    throw new PdfError('notFound', `${index + 1}번째 표시의 글을 찾지 못했습니다: "${mark.quote}"${suggestion ? `. 비슷한 원문(${suggestion.page}쪽): "${suggestion.text}"` : ''}`);
  };

  // 양식

  const readFields = async (): Promise<{ field: FormField; view: PdfField }[]> =>
    (await doc.forms.list()).fields.map((field) => {
      const base = { name: field.name, label: field.alternateName ?? field.name, options: [] as string[], required: field.required, readOnly: field.readOnly };
      switch (field.kind) {
        case 'text': return { field, view: { ...base, kind: field.kind, value: field.value } };
        case 'checkbox': return { field, view: { ...base, kind: field.kind, value: field.checked } };
        case 'radio': return { field, view: { ...base, kind: field.kind, value: field.value, options: field.widgets.map((widget) => widget.exportValue) } };
        case 'combobox': return { field, view: { ...base, kind: field.kind, value: field.value, options: field.options.map((option) => option.value) } };
        case 'listbox': return { field, view: { ...base, kind: field.kind, value: field.selectedValues, options: field.options.map((option) => option.value) } };
        default: return { field, view: { ...base, kind: 'other', value: null } };
      }
    });
  const fieldValue = ({ field, view }: { field: FormField; view: PdfField }, value: string | boolean | string[] | null): FormFieldValue => {
    const wrong = (hint: string) => new PdfError('invalidInput', `'${view.name}' 칸: ${hint}`);
    if (view.readOnly || view.kind === 'other') throw wrong('채울 수 없는 칸입니다');
    if (view.kind === 'checkbox') {
      if (typeof value !== 'boolean') throw wrong('true나 false를 넣어 주세요');
      return { checked: value };
    }
    const values = Array.isArray(value) ? value : value === null || value === '' ? [] : [value];
    if (values.some((one) => typeof one !== 'string')) throw wrong('글을 넣어 주세요');
    const free = view.kind === 'text' || (field.kind === 'combobox' && field.edit);
    const unknown = free ? undefined : values.find((one) => !view.options.includes(one as string));
    if (unknown !== undefined) throw wrong(`'${unknown}'은(는) 고를 수 없습니다. 가능한 값: ${view.options.join(', ')}`);
    if (view.kind === 'listbox') return { selectedValues: values as string[] };
    if (Array.isArray(value)) throw wrong('값을 하나만 넣어 주세요');
    if (field.kind === 'text' && field.maxLength && (value as string | null ?? '').length > field.maxLength) throw wrong(`${field.maxLength}자까지 넣을 수 있습니다`);
    return { value: (value as string | null) || null };
  };

  const handlers: Handlers = {
    async info() {
      const pages = await listPages();
      const meta = await doc.metadata.get();
      const loaded = await Promise.all(pages.map(textOf));
      return {
        title: meta.title,
        author: meta.author,
        pageCount: pages.length,
        pages: pages.map((p) => ({ page: p.index + 1, label: p.label, width: p.size.width, height: p.size.height, rotation: p.rotation })),
        pagesWithoutText: loaded.flatMap(({ snapshot }, index) => (snapshot.text.trim() ? [] : [index + 1])),
      };
    },
    async readText({ pages: numbers, maxChars = 20_000 }) {
      const all = await listPages();
      const wanted = numbers ? pick(all, numbers) : all;
      const read: { page: number; text: string }[] = [];
      let left = maxChars;
      for (const page of wanted) {
        const { text } = (await textOf(page)).snapshot;
        // 한 쪽은 자르지 않는다. 첫 쪽은 길어도 준다
        if (read.length > 0 && text.length > left) return { pages: read, nextPage: page.index + 1 };
        read.push({ page: page.index + 1, text });
        left -= text.length;
      }
      return { pages: read, nextPage: null };
    },
    async readPieces({ pages: numbers }) {
      const all = await listPages();
      const read: PdfCommands['readPieces']['output']['pages'] = [];
      for (const page of pick(all, numbers)) {
        const { snapshot, layout } = await textOf(page);
        const linesOf = (start: number, end: number): TextLine[] =>
          layout.segments(charRangeForTextOffsets(snapshot, { start, count: end - start })).flatMap((line) => {
            const region = toRegion([line.rect], page.size);
            return region ? [{ start, end, region }] : [];
          });
        const lines = [...snapshot.text.matchAll(/[^\r\n]+/g)].flatMap(({ index, 0: line }) => linesOf(index, index + line.length));
        const pieces = splitPieces(snapshot.text, lines);
        read.push({ page: page.index + 1, pieces: pieces.map(({ kind, start, end }) => ({ kind, text: snapshot.text.slice(start, end).replace(/\s*[\r\n]+\s*/g, ' '), regions: linesOf(start, end).map((line) => line.region) })) });
      }
      return { pages: read };
    },
    async outline() {
      const [{ items }, pages] = [await doc.outline.get(), await listPages()];
      const depths = new Map<number, number>();
      return {
        items: items.map((item) => {
          const depth = item.parent ? (depths.get(item.parent.objectNumber) ?? 0) + 1 : 0;
          depths.set(item.ref.objectNumber, depth);
          const target = item.target?.kind === 'goto' ? item.target.destination.page : null;
          const page = target ? pages.find((p) => pageRefsEqual(p.ref, target)) : undefined;
          return { title: item.title, depth, page: page ? page.index + 1 : null };
        }),
      };
    },
    async pageImage({ page: number, width = 1000 }) {
      const page = pick(await listPages(), [number])[0]!;
      const image = await doc.page(page.ref).render.image({ viewport: { kind: 'width', width }, format: 'png' });
      return { page: number, width: image.width, height: image.height, mimeType: image.mimeType, bytes: new Uint8Array(await (await image.blob()).arrayBuffer()) };
    },
    async search({ limit = 100, ...query }) {
      const pages = await listPages();
      const matches: PdfCommands['search']['output']['matches'] = [];
      let cursor: string | undefined;
      do {
        const slice = await doc.search.query({ ...query, snippets: true, limit: { matches: limit - matches.length }, ...(cursor ? { cursor } : {}) });
        for (const match of slice.matches) {
          const page = pages.find((p) => pageRefsEqual(p.ref, match.page));
          if (!page) continue;
          const parts = match.segments.flatMap((segment) => {
            const region = toRegion([segment.rect], page.size);
            return region ? [{ page: page.index + 1, region }] : [];
          });
          matches.push({ page: page.index + 1, before: match.snippet?.before ?? '', text: match.snippet?.match ?? query.text, after: match.snippet?.after ?? '', parts });
        }
        cursor = slice.nextCursor ?? undefined;
      } while (cursor && matches.length < limit);
      return { matches, more: cursor !== undefined };
    },
    async locate({ quote, page }) {
      const { found, suggestion } = await locateAll(quote);
      return { evidence: nearest(found, page) ?? null, count: found.length, suggestion };
    },
    async checkEvidence({ evidence }) {
      const { found, suggestion } = await locateAll(evidence.quote);
      if (found.length === 0) return { ok: false, reason: 'missing', evidence: null, suggestion };
      const covered = found.find((real) => evidence.parts.length > 0 && evidence.parts.every((part) => real.parts.some((line) => line.page === part.page && overlap(line.region, part.region) > 0.5)));
      return covered ? { ok: true, evidence: covered } : { ok: false, reason: 'moved', evidence: nearest(found, evidence.parts[0]?.page) ?? null, suggestion: null };
    },

    async listMarks({ pages }) {
      const marks = (await loadMarks()).map(({ mark }) => mark);
      return { marks: pages ? marks.filter((mark) => pages.includes(mark.page)) : marks };
    },
    async addMarks({ marks }, agent) {
      const pages = await listPages();
      const ops: ChangeOp[] = [];
      for (const [index, mark] of marks.entries()) {
        const byPage = Map.groupBy(await place(mark, index), (part) => part.page);
        for (const [number, parts] of byPage) {
          const page = pick(pages, [number])[0]!;
          ops.push({ type: 'annotations.create', page: page.ref, data: draftMark(mark, parts.map((part) => part.region), page, agent) });
        }
      }
      const { items } = await writer.apply('addMarks', ops);
      const made = items.flatMap((item) => (item.type === 'annotations.create' ? [item.annotation as Annotation] : []));
      return { marks: readMarks(made, pages).map(({ mark }) => mark) };
    },
    async updateMark({ id, text, color }, agent) {
      const { annotation, mark } = await recordOf(id, agent);
      if (text === undefined && color === undefined) throw new PdfError('invalidInput', 'text나 color를 넣어 주세요');
      if (color !== undefined && mark.color === null) throw new PdfError('invalidInput', '색을 바꿀 수 없는 표시입니다');
      const patch = { subtype: annotation.subtype, ...(text !== undefined ? { contents: text } : {}), ...(color !== undefined ? (annotation.subtype === 'free-text' ? { fontColor: color } : { color }) : {}) };
      await writer.apply('updateMark', [{ type: 'annotations.update', ref: annotation.ref, patch } as ChangeOp]);
      return { mark: await markOf(id) };
    },
    async removeMarks({ ids }, agent) {
      const records = [];
      for (const id of new Set(ids)) records.push(await recordOf(id, agent));
      // 엔진이 표시를 지우며 답글까지 지울 수 있어, 답글부터 지운다
      await writer.apply('removeMarks', records.flatMap(({ family }) => [...family].reverse().map((ref) => ({ type: 'annotations.delete' as const, ref }))));
      return { changed: records.length };
    },
    async replyMark({ id, text }, agent) {
      const { annotation } = await recordOf(id);
      await writer.apply('replyMark', [{ type: 'annotations.create', page: annotation.page, data: draftReply(annotation, text, agent) }]);
      return { mark: await markOf(id) };
    },
    async reviewMark({ id, status }) {
      const { annotation } = await recordOf(id);
      await writer.apply('reviewMark', [{ type: 'annotations.create', page: annotation.page, data: draftStatus(annotation, status) }]);
      return { mark: await markOf(id) };
    },

    async listFields() {
      return { fields: (await readFields()).map(({ view }) => view) };
    },
    async fillFields({ values }) {
      const fields = await readFields();
      const ops = Object.entries(values).map(([name, value]): ChangeOp => {
        const target = fields.find(({ view }) => view.name === name);
        if (!target) throw new PdfError('notFound', `'${name}' 칸이 없습니다. 있는 칸: ${fields.map(({ view }) => view.name).join(', ') || '없음'}`);
        return { type: 'forms.setValue', field: target.field.ref, value: fieldValue(target, value) };
      });
      if (ops.length === 0) throw new PdfError('invalidInput', '채울 값을 넣어 주세요');
      await writer.apply('fillFields', ops);
      return handlers.listFields({});
    },

    async rotatePages({ pages: numbers, by }) {
      const targets = pick(await listPages(), numbers);
      const byRotation = Map.groupBy(targets, (page) => ((page.rotation + by) % 360) as PageLayout['rotation']);
      await writer.apply('rotatePages', [...byRotation].map(([rotation, pages]) => ({ type: 'pages.rotate', pages: pages.map((page) => page.ref), rotation })));
      return { changed: targets.length };
    },
    async movePages({ pages: numbers, before }) {
      const all = await listPages();
      if (before !== undefined && numbers.includes(before)) throw new PdfError('invalidInput', '옮기는 쪽 앞으로는 옮길 수 없습니다');
      const targets = pick(all, numbers);
      await writer.apply('movePages', [{ type: 'pages.reorder', pages: targets.map((page) => page.ref), position: positionOf(all, before) }]);
      return { changed: targets.length };
    },
    async deletePages({ pages: numbers }) {
      const all = await listPages();
      const targets = pick(all, numbers);
      if (targets.length === all.length) throw new PdfError('invalidInput', '모든 쪽을 지울 수는 없습니다');
      await writer.apply('deletePages', [{ type: 'pages.delete', pages: targets.map((page) => page.ref) }]);
      return { changed: targets.length };
    },
    async insertBlankPage({ before }) {
      const all = await listPages();
      const { width, height } = all[(before ?? all.length) - 1]?.size ?? all[0]!.size;
      await writer.apply('insertBlankPage', [{ type: 'pages.insertBlank', spec: { size: { width, height } }, position: positionOf(all, before) }]);
      return { changed: 1 };
    },
    async insertPdf({ bytes, before }) {
      const all = await listPages();
      await writer.apply('insertPdf', [{ type: 'pages.insert', source: bytes.slice(), position: positionOf(all, before) }]);
      return { changed: (await listPages()).length - all.length };
    },
    async extractPages({ pages }) {
      return { bytes: await doc.pages.extract(pick(await listPages(), pages).map((page) => page.ref)) };
    },
    async applyRedactions({ ids }) {
      const waiting = (await loadMarks()).filter(({ mark }) => mark.kind === 'redaction');
      const targets = ids ? ids.map((id) => waiting.find(({ mark }) => mark.id === id) ?? missing(id)) : waiting;
      if (targets.length === 0) throw new PdfError('notFound', '가리기 후보가 없습니다');
      await doc.redaction.apply({ annotations: targets.map(({ annotation }) => annotation.ref) });
      hidden = true;
      texts.clear();
      writer.forget();
      return { changed: targets.length };
      function missing(id: string): never {
        throw new PdfError('notFound', `가리기 후보 ${id}이(가) 없습니다`);
      }
    },
    undo: async () => ({ done: await writer.undo() }),
    redo: async () => ({ done: await writer.redo() }),

    async exportMarks({ ids }) {
      const records = await loadMarks();
      const wanted = ids ? await Promise.all(ids.map((id) => recordOf(id))) : records;
      return { json: encodeMarks(await doc.annotations.export({ refs: wanted.flatMap(({ family }) => family) })) };
    },
    async importMarks({ json }) {
      const bundle = decodeMarks(json);
      if (bundle.items.length === 0) return { added: 0, skipped: 0 };
      const result = await writer.verb('importMarks', (target, opId) => target.annotations.import(bundle, { opId }));
      return { added: result.annotations.length, skipped: bundle.items.length - result.annotations.length };
    },
    save: async () => ({ bytes: await doc.download({ mode: hidden ? 'rewrite' : 'incremental' }) }),
  };

  // 앞 명령이 끝난 뒤에 다음 명령을 한다. 쪽 번호와 표시가 중간에 바뀌지 않는다
  let queue: Promise<unknown> = Promise.resolve();
  return {
    run(command, input, { agent } = {}) {
      const task = async () => {
        const spec = COMMANDS[command];
        if (!spec) throw new PdfError('invalidInput', `모르는 명령입니다: ${command}`);
        const parsed = spec.input.safeParse(input);
        if (!parsed.success) throw new PdfError('invalidInput', z.prettifyError(parsed.error));
        if (agent && spec.appOnly) throw new PdfError('notApproved', `${command}은(는) 에이전트가 부를 수 없습니다`);
        if (agent && spec.access === 'approve' && !(await approve?.({ command, input: parsed.data, agent }))) {
          throw new PdfError('notApproved', `사용자가 ${command}을(를) 승인하지 않았습니다`);
        }
        try {
          await writer.settle();
          const handler = handlers[command] as (input: unknown, agent?: string) => Promise<never>;
          return await handler(parsed.data, agent);
        } catch (error) {
          if (error instanceof PdfError) throw error;
          const refused = EngineError.is(error, EngineErrorCode.InvalidArg);
          throw new PdfError(refused ? 'invalidInput' : 'failed', error instanceof Error ? error.message : String(error), { cause: error });
        }
      };
      const result = queue.then(task);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
