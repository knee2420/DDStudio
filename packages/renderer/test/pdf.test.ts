import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { makeSamplePdf } from '../dev/samplePdf';
import { evidenceMarkers, parseEvidenceTag, toEvidenceTag, type PdfCommandName, type PdfTool } from '../src/index';
import { openPdf, PdfError, pdfTools, type OpenPdfOptions, type OpenedPdf } from '../src/node';

const sample = (name: string) => readFile(join(import.meta.dirname, `../dev/samples/${name}.pdf`)).then((file) => new Uint8Array(file));
const opened: OpenedPdf[] = [];
async function open(source: string | Uint8Array, options?: OpenPdfOptions) {
  const pdf = await openPdf(typeof source === 'string' ? await sample(source) : source, options);
  opened.push(pdf);
  return pdf;
}
afterEach(async () => {
  await Promise.all(opened.splice(0).map((pdf) => pdf.close()));
});
const failure = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => (error instanceof PdfError ? error.code : error));
const textOf = async (pdf: OpenedPdf) => (await pdf.run('readText', {})).pages.map((page) => page.text);

it('문서 정보, 쪽별 글, 목차, 쪽 그림을 읽는다', async () => {
  const pdf = await open('report');
  const info = await pdf.run('info', {});
  expect(info).toMatchObject({ title: '소형 사무실 커피 구독 시장 조사', pageCount: 4, pagesWithoutText: [] });
  const first = await pdf.run('readText', { maxChars: 500 });
  expect(first.pages.map((page) => page.page)).toEqual([1]);
  expect(first.nextPage).toBe(2);
  expect((await pdf.run('readText', { pages: [4] })).pages[0]!.text).toContain('해지 이유와 위험');
  const { items } = await pdf.run('outline', {});
  expect(items.find((item) => item.title === '2. 시장 규모')).toEqual({ title: '2. 시장 규모', depth: 1, page: 2 });
  const image = await pdf.run('pageImage', { page: 2, width: 600 });
  expect(image).toMatchObject({ width: 600, mimeType: 'image/png' });
  expect([...image.bytes.slice(1, 4)]).toEqual([...Buffer.from('PNG')]);
});

it('쪽을 문장과 제목과 표의 칸으로 나누고 줄마다 자리를 준다', async () => {
  const pdf = await open('report');
  const [first, second] = (await pdf.run('readPieces', { pages: [1, 2] })).pages;
  const summary = first!.pieces.map((piece) => `${piece.kind}: ${piece.text}`);
  expect(summary).toContain('heading: 1. 요약');
  expect(summary).toContain('sentence: 2년 전 같은 조사의 21%보다 크게 늘었다.');
  const wrapped = first!.pieces.find((piece) => piece.text.startsWith('직원 5~30명'))!;
  expect(wrapped.text).toBe('직원 5~30명 규모의 사무실 420곳을 조사한 결과, 커피 구독을 이용하는 곳은 전체의 38%였다.');
  expect(wrapped.regions).toHaveLength(2);
  expect(second!.pieces.filter((piece) => piece.kind === 'cell').length).toBeGreaterThan(3);
  expect(await failure(pdf.run('readPieces', { pages: [9] }))).toBe('invalidInput');
});

it('문서 전체를 끝까지 찾고 앞뒤 글과 자리를 준다', async () => {
  const pdf = await open(makeSamplePdf(120));
  expect((await pdf.run('search', { text: 'page 90' })).matches.map((match) => match.page)).toEqual([90]);
  const all = await pdf.run('search', { text: 'Sample', limit: 30 });
  expect([all.matches.length, all.more]).toEqual([30, true]);
  const report = await open('report');
  const percents = await report.run('search', { text: '\\d+(\\.\\d+)?%', regex: true });
  expect(percents.matches.map((match) => match.text)).toContain('17.5%');
  expect(percents.matches[0]!.before.length).toBeGreaterThan(0);
  expect(await failure(report.run('search', { text: '(', regex: true }))).toBe('invalidInput');
});

it('줄이 갈리고 띄어쓰기가 달라도, 다음 쪽으로 이어져도 인용문의 자리를 찾는다', async () => {
  const pdf = await open('report');
  const wrapped = await pdf.run('locate', { quote: '응답자의 61%가 원두 주문과 기계 청소를 맡길 수 있다는 점' });
  expect(wrapped.count).toBe(1);
  expect(wrapped.evidence!.parts.map((part) => part.page)).toEqual([1, 1]);
  const across = await pdf.run('locate', { quote: '조사팀은 배송 거점을 늘리는 것보다' });
  expect(across.evidence!.parts.map((part) => part.page)).toEqual([2, 3]);
  expect(evidenceMarkers('a', across.evidence!)[0]).toMatchObject({ id: 'a#0', group: 'a', continuesOn: 3 });
  const near = await pdf.run('locate', { quote: '해지율', page: 4 });
  expect(near.count).toBeGreaterThan(2);
  expect(near.evidence!.parts[0]!.page).toBe(4);
});

it('틀린 인용은 비슷한 원문을, 틀린 자리는 바른 자리를 알려 준다', async () => {
  const pdf = await open('report');
  const quote = '연평균 성장률은 17.5%이며';
  const { evidence } = await pdf.run('locate', { quote });
  expect(await pdf.run('checkEvidence', { evidence: evidence! })).toMatchObject({ ok: true });
  const moved = await pdf.run('checkEvidence', { evidence: { quote, parts: [{ page: 1, region: { x: 0, y: 0, width: 0.2, height: 0.1 } }] } });
  expect(moved).toMatchObject({ ok: false, reason: 'moved', evidence: { parts: [{ page: 2 }, { page: 2 }] } });
  const wrong = await pdf.run('checkEvidence', { evidence: { quote: '연평균 성장률은 71.5%이며, 지금 추세가 이어지면', parts: [] } });
  expect(wrong).toMatchObject({ ok: false, reason: 'missing', evidence: null, suggestion: { page: 2 } });
  expect(!wrong.ok && wrong.suggestion!.text).toContain('17.5%');
  expect((await pdf.run('locate', { quote: '달 탐사선의 연료 탱크 압력' })).suggestion).toBeNull();
  // 문서에 적은 인용 글에서 되살려도 맞는 자리로 본다
  const tag = toEvidenceTag('sources/report.pdf', evidence!);
  expect(tag).toMatch(/^<<resource: sources\/report\.pdf #p2 #bbox\(\d+,\d+,\d+,\d+\) \| 연평균/);
  expect(parseEvidenceTag(tag)).toMatchObject({ target: 'sources/report.pdf', page: 2, evidence: { quote: '연평균 성장률은 17.5%이며' } });
});

it('표시를 달고 고치고 답하고 검토하고, 저장한 뒤에도 남아 있다', async () => {
  const pdf = await open('report', { author: '사용자' });
  const { marks } = await pdf.run('addMarks', {
    marks: [
      { kind: 'highlight', quote: '2026년 소형 사무실 커피 구독 시장은 1,240억 원으로 추정된다', text: '핵심 수치' },
      { kind: 'note', quote: '표본 오차', text: '표본이 충분한지 확인' },
      ...(['underline', 'strikeout', 'squiggly', 'box', 'text'] as const).map((kind) => ({ kind, parts: [{ page: 4, region: { x: 0.1, y: 0.8, width: 0.3, height: 0.04 } }], text: kind })),
    ],
  }, { agent: '조사 에이전트' });
  expect(marks.map((mark) => mark.kind).sort()).toEqual(['box', 'highlight', 'note', 'squiggly', 'strikeout', 'text', 'underline']);
  const highlight = marks.find((mark) => mark.kind === 'highlight')!;
  expect(highlight).toMatchObject({ page: 2, text: '핵심 수치', agent: '조사 에이전트', author: '사용자', status: 'open' });

  await pdf.run('updateMark', { id: highlight.id, text: '바뀐 메모', color: '#00aa00' });
  await pdf.run('replyMark', { id: highlight.id, text: '확인했음' });
  await pdf.run('reviewMark', { id: highlight.id, status: 'rejected' });
  await pdf.run('reviewMark', { id: highlight.id, status: 'accepted' });
  const reopened = await open((await pdf.run('save', {})).bytes);
  const saved = (await reopened.run('listMarks', { pages: [2] })).marks;
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ text: '바뀐 메모', color: '#00aa00', status: 'accepted', agent: '조사 에이전트', replies: [{ text: '확인했음', author: '사용자' }] });
  await reopened.run('removeMarks', { ids: [saved[0]!.id] });
  expect((await reopened.run('listMarks', { pages: [2] })).marks).toEqual([]);
});

it('하나라도 못 찾으면 아무 표시도 달지 않고, 변경은 차례로 되돌리고 다시 한다', async () => {
  const pdf = await open('report');
  const count = async () => (await pdf.run('listMarks', {})).marks.length;
  const error = await pdf.run('addMarks', { marks: [{ kind: 'highlight', quote: '1,240억 원' }, { kind: 'highlight', quote: '연평균 성장률은 99%이며, 지금 추세가' }] }).catch((e: PdfError) => e);
  expect(error).toMatchObject({ code: 'notFound', message: expect.stringMatching(/2번째 표시.*비슷한 원문\(2쪽\)/s) });
  expect(await count()).toBe(0);
  expect(await pdf.run('undo', {})).toEqual({ done: false });
  await pdf.run('addMarks', { marks: [{ kind: 'highlight', quote: '1,240억 원' }] });
  await pdf.run('addMarks', { marks: [{ kind: 'underline', quote: '1,710억 원' }] });
  await pdf.run('undo', {});
  expect(await count()).toBe(1);
  await pdf.run('undo', {});
  expect(await count()).toBe(0);
  await pdf.run('redo', {});
  await pdf.run('redo', {});
  expect(await count()).toBe(2);
  expect(await pdf.run('redo', {})).toEqual({ done: false });
});

it('표시만 따로 저장했다가 원본에 다시 얹고, 두 번 얹어도 늘지 않는다', async () => {
  const pdf = await open('report');
  const { marks } = await pdf.run('addMarks', { marks: [{ kind: 'highlight', quote: '1,240억 원', text: '메모' }, { kind: 'note', quote: '표본 오차' }] }, { agent: 'a' });
  await pdf.run('replyMark', { id: marks[1]!.id, text: '답' });
  const { json } = await pdf.run('exportMarks', {});
  const fresh = await open('report');
  expect(await fresh.run('importMarks', { json })).toEqual({ added: 3, skipped: 0 });
  expect(await fresh.run('importMarks', { json })).toMatchObject({ added: 0 });
  const found = (await fresh.run('listMarks', {})).marks;
  expect(found.map((mark) => [mark.kind, mark.text, mark.agent, mark.replies.length])).toEqual((await pdf.run('listMarks', {})).marks.map((mark) => [mark.kind, mark.text, mark.agent, mark.replies.length]));
  expect(await failure(fresh.run('importMarks', { json: '{}' }))).toBe('invalidInput');
});

it('양식을 이름으로 채우고, 하나라도 잘못되면 채우지 않는다', async () => {
  const pdf = await open('application');
  const { fields } = await pdf.run('listFields', {});
  expect(fields.map((field) => [field.name, field.kind])).toEqual([['company', 'text'], ['manager', 'text'], ['headcount', 'text'], ['bean', 'combobox'], ['cleaning', 'checkbox'], ['note', 'text']]);
  expect(fields[3]!.options).toEqual(['고소한 맛', '산미 있는 맛', '디카페인']);
  const wrong: Record<string, string>[] = [{ company: '가상 상사', bean: '없는 맛' }, { company: '가상 상사', cleaning: '예' }, { company: '가상 상사', headcount: '12345' }];
  for (const values of wrong) {
    expect(await failure(pdf.run('fillFields', { values }))).toBe('invalidInput');
  }
  expect(await failure(pdf.run('fillFields', { values: { nope: '1' } }))).toBe('notFound');
  expect((await pdf.run('listFields', {})).fields[0]!.value).toBeFalsy();
  await pdf.run('fillFields', { values: { company: '가상 상사', headcount: '12', bean: '디카페인', cleaning: true } });
  const saved = await open((await pdf.run('save', {})).bytes);
  expect((await saved.run('listFields', {})).fields.map((field) => field.value)).toEqual(['가상 상사', fields[1]!.value, '12', '디카페인', true, fields[5]!.value]);
});

it('쪽을 돌리고 옮기고 지우고 넣고 뽑고, 모두 되돌린다', async () => {
  const pdf = await open('report');
  const original = await textOf(pdf);
  const mark = (await pdf.run('addMarks', { marks: [{ kind: 'highlight', quote: '1,240억 원' }] })).marks[0]!;
  await pdf.run('movePages', { pages: [2], before: 1 });
  expect(await textOf(pdf)).toEqual([original[1], original[0], original[2], original[3]]);
  expect((await pdf.run('listMarks', {})).marks[0]).toMatchObject({ id: mark.id, page: 1 });
  await pdf.run('rotatePages', { pages: [1, 3], by: 90 });
  expect((await pdf.run('info', {})).pages.map((page) => page.rotation)).toEqual([90, 0, 90, 0]);
  await pdf.run('deletePages', { pages: [4] });
  await pdf.run('insertBlankPage', { before: 1 });
  await pdf.run('insertPdf', { bytes: await sample('application') });
  const info = await pdf.run('info', {});
  expect([info.pageCount, info.pagesWithoutText]).toEqual([7, [1]]);
  const part = await open((await pdf.run('extractPages', { pages: [2, 5] })).bytes);
  expect((await textOf(part))[0]).toBe(original[1]);
  expect((await textOf(part))[1]).toContain('커피 구독 신청서');
  for (let i = 0; i < 6; i += 1) await pdf.run('undo', {});
  expect(await textOf(pdf)).toEqual(original);
  expect(await failure(pdf.run('deletePages', { pages: [1, 2, 3, 4] }))).toBe('invalidInput');
  expect(await failure(pdf.run('movePages', { pages: [1], before: 9 }))).toBe('invalidInput');
});

it('가리기는 후보만 달다가, 적용하면 저장한 파일의 어디에도 글이 남지 않는다', async () => {
  const pdf = await open('application');
  const phones = (await pdf.run('search', { text: '01\\d-\\d{4}-\\d{4}', regex: true })).matches;
  expect(phones.length).toBeGreaterThan(0);
  await pdf.run('addMarks', { marks: phones.map((match) => ({ kind: 'redaction' as const, parts: match.parts })) });
  expect((await textOf(pdf))[1]).toContain('010-0000-1234');
  expect(await pdf.run('applyRedactions', {})).toEqual({ changed: phones.length });
  expect((await textOf(pdf))[1]).not.toContain('010-0000-1234');
  expect(await pdf.run('undo', {})).toEqual({ done: false });
  const { bytes } = await pdf.run('save', {});
  // 덧붙여 저장했다면 앞 판이 남아 끝 표시가 둘 이상이다
  expect(Buffer.from(bytes).toString('latin1').match(/%%EOF/g)).toHaveLength(1);
  expect((await textOf(await open(bytes)))[1]).not.toContain('010-0000-1234');
});

it('에이전트는 도구만 쓰고, 위험한 명령은 승인을 받고, 남의 표시는 못 바꾼다', async () => {
  const asked: PdfCommandName[] = [];
  let answer = false;
  const pdf = await open('application', { approve: async ({ command, agent }) => (asked.push(command), expect(agent).toBe('비서'), answer) });
  const tools = new Map<string, PdfTool>(pdfTools(pdf, '비서').map((tool) => [tool.name, tool]));
  for (const name of ['save', 'undo', 'redo', 'reviewMark', 'insertPdf', 'extractPages', 'exportMarks', 'importMarks']) expect(tools.has(name)).toBe(false);
  expect([...tools.values()].filter((tool) => tool.access === 'approve').map((tool) => tool.name)).toEqual(['deletePages', 'applyRedactions']);
  for (const tool of tools.values()) expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });

  const mine = (await pdf.run('addMarks', { marks: [{ kind: 'highlight', quote: '원두는 매달' }] })).marks[0]!;
  const run = (name: PdfCommandName, input: unknown) => tools.get(name)!.run(input);
  expect(await failure(run('updateMark', { id: mine.id, text: '고침' }))).toBe('notYours');
  expect(await failure(run('removeMarks', { ids: [mine.id] }))).toBe('notYours');
  await run('replyMark', { id: mine.id, text: '답글은 됩니다' });
  await run('addMarks', { marks: [{ kind: 'redaction', quote: '김가상' }] });
  expect(await failure(run('applyRedactions', {}))).toBe('notApproved');
  expect(await failure(run('deletePages', { pages: [3] }))).toBe('notApproved');
  expect(await failure(pdf.run('save', {}, { agent: '비서' }))).toBe('notApproved');
  expect((await textOf(pdf))[1]).toContain('김가상');
  answer = true;
  await run('applyRedactions', {});
  expect((await textOf(pdf))[1]).not.toContain('김가상');
  expect(asked).toEqual(['applyRedactions', 'deletePages', 'applyRedactions']);
});

it('비밀번호, 깨진 파일, 잘못된 입력을 구분해 알린다', async () => {
  const locked = await sample('locked');
  expect(await failure(openPdf(locked))).toBe('password');
  expect(await failure(openPdf(locked, { password: '0000' }))).toBe('password');
  expect((await (await open(locked, { password: '1234' })).run('info', {})).pageCount).toBe(4);
  expect(await failure(openPdf(new TextEncoder().encode('PDF가 아님')))).toBe('broken');
  const pdf = await open('report');
  expect(await failure(pdf.run('readText', { pages: [9] }))).toBe('invalidInput');
  expect(await failure(pdf.run('addMarks', { marks: [{ kind: 'highlight' }] }))).toBe('invalidInput');
  expect(await failure(pdf.run('readText', { page: 1 } as object))).toBe('invalidInput');
  expect(await failure(pdf.run('updateMark', { id: '없음', text: 'a' }))).toBe('notFound');
});
