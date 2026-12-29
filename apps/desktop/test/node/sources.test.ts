import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { Claim, Mark, Piece, TaskRequest, Verdict } from 'contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ToolScope } from '../../src/platform/agentTasks/common/toolScope';
import { openPdfFile } from '../../src/platform/documentReader/node/formats/pdf';
import { openTextFile } from '../../src/platform/documentReader/node/formats/text';
import { extractPage } from '../../src/platform/webContentExtractor/node/extractPage';
import { fetchPage, type FetchGuard } from '../../src/platform/webContentExtractor/node/fetchPage';
import { isPublicAddress, requireWebUrl } from '../../src/platform/webContentExtractor/node/publicAddress';
import { checkVerdict, missingNumbers } from '../../src/workbench/contrib/evidence/node/checkVerdict';
import { joinAnchors, placeMark } from '../../src/workbench/contrib/marks/common/placeMark';

const bytes = (text: string) => new TextEncoder().encode(text);
const page = (text: string): Uint8Array => bytes(`<!doctype html><html><head><title>제목 | 사이트</title><meta name="author" content="아무개"><meta property="article:published_time" content="2026-01-02"></head><body>${text}</body></html>`);
const paragraph = '이 글은 본문이라고 볼 만큼 길어야 하므로 문장을 이어 적는다. 지난해 매출은 1,240억 원이었고, 그 앞 해보다 12.5% 늘었다. '.repeat(4);

describe('글 자료', () => {
  const text = '---\nsource: "x"\n---\n\n머리글이다. 둘째 문장이다.\n\n# 첫 제목\n\n- 하나는 3.5개다. 둘이다.\n\n| 해 | 값 |\n| --- | --- |\n| 2025 | 1,240 |\n';
  it('제목마다 한 쪽이고, 자리는 원래 글을 가리킨다', async () => {
    const file = await openTextFile(bytes(text), 'a.md');
    const { pages, outline } = await file.describe();
    expect([pages, outline.map((item) => [item.title, item.page])]).toEqual([2, [['첫 제목', 2]]]);
    const pieces = [...(await file.pieces(1)), ...(await file.pieces(2))];
    expect(pieces.map((piece) => piece.text)).toEqual(['머리글이다.', '둘째 문장이다.', '첫 제목', '하나는 3.5개다.', '둘이다.', '해', '값', '2025', '1,240']);
    for (const { text: own, anchor } of pieces) expect(anchor.kind === 'text' && text.slice(anchor.start, anchor.end)).toBe(own);
  });
});

it('PDF를 문장과 자리로 나누고 쪽을 그림으로 준다', async () => {
  const file = await openPdfFile(new Uint8Array(readFileSync(new URL('../../../../packages/renderer/dev/samples/report.pdf', import.meta.url))), 'report.pdf');
  const { pages } = await file.describe();
  expect(pages).toBeGreaterThan(1);
  const pieces = await file.pieces(1);
  expect(pieces.length).toBeGreaterThan(3);
  for (const { anchor } of pieces) {
    if (anchor.kind !== 'page') throw new Error('쪽 자리가 아니다');
    for (const { page: at, region } of anchor.parts) {
      expect(at).toBe(1);
      expect(region.x >= 0 && region.y >= 0 && region.x + region.width <= 1.001 && region.y + region.height <= 1.001).toBe(true);
    }
  }
  expect([...(await file.pageImage(1, 300)).subarray(1, 4)]).toEqual([80, 78, 71]);
  await file.close();
}, 20_000);

describe('웹', () => {
  it('안쪽 주소는 열지 않는다', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '2002:7f00:1::', '0.0.0.0']) expect([address, isPublicAddress(address)]).toEqual([address, false]);
    expect(isPublicAddress('1.1.1.1') && isPublicAddress('2606:4700::1111')).toBe(true);
    for (const url of ['file:///c:/x', 'http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/', 'http://a:b@example.com/', '아님']) expect(() => requireWebUrl(url)).toThrow();
    expect(requireWebUrl('https://example.com/a').hostname).toBe('example.com');
  });

  it('본문만 꺼내 글로 바꾼다', () => {
    const { title, author, published, content } = extractPage({ url: 'https://example.com/post', type: 'text/html', charset: 'utf-8', bytes: page(`<nav>메뉴 메뉴</nav><article><h1>큰 제목</h1><p>${paragraph}</p><p><a href="/next">다음</a> <a href="javascript:alert(1)">나쁜 것</a></p><table><tr><th>해</th><th>값</th></tr><tr><td>2025</td><td>a|b</td></tr></table><p>${paragraph}</p></article><script>alert(1)</script><footer>바닥글</footer>`) });
    if (content.kind !== 'text') throw new Error('글이 아니다');
    expect([author, published]).toEqual(['아무개', '2026-01-02']);
    expect(title).toContain('제목');
    expect(content.markdown).toContain('1,240억 원');
    expect(content.markdown).toContain('[다음](https://example.com/next)');
    expect(content.markdown).toContain('| 2025 | a\\|b |');
    expect(content.markdown).not.toMatch(/javascript:|alert|메뉴 메뉴|바닥글/);
  });
  it('로그인 화면은 본문이 아니다', () => {
    expect(() => extractPage({ url: 'https://example.com/', type: 'text/html', charset: null, bytes: page('<form><input type="password"></form>') })).toThrow('로그인');
  });

  describe('받기', () => {
    let server: Server;
    let base = '';
    // 시험 서버만 안쪽 주소를 허락한다. 옮겨 간 곳은 정말로 검사한다
    const guard: FetchGuard = { check: (url) => (url.startsWith(base) ? new URL(url) : requireWebUrl(url)), lookup: (_, options, callback) => (options.all ? callback(null, [{ address: '127.0.0.1', family: 4 }]) : callback(null, '127.0.0.1', 4)) };
    beforeAll(async () => {
      server = createServer((request, response) => {
        if (request.url === '/move') response.writeHead(302, { location: '/ok' }).end();
        else if (request.url === '/inside') response.writeHead(302, { location: 'http://169.254.169.254/latest' }).end();
        else if (request.url === '/loop') response.writeHead(302, { location: '/loop' }).end();
        else if (request.url === '/closed') response.writeHead(403).end();
        else response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('안녕');
      });
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => void server.close());
    const get = (path: string) => fetchPage(base + path, new AbortController().signal, guard);

    it('옮겨 간 곳을 따라가되, 안쪽으로 보내면 멈춘다', async () => {
      const moved = await get('/move');
      expect([moved.url, moved.type, new TextDecoder().decode(moved.bytes)]).toEqual([`${base}/ok`, 'text/html', '안녕']);
      await expect(get('/inside')).rejects.toMatchObject({ code: 'denied' });
      await expect(get('/loop')).rejects.toMatchObject({ code: 'io_error' });
      await expect(get('/closed')).rejects.toMatchObject({ code: 'denied' });
    });
  });
});

const piece = (index: number, text: string, start = index * 100): Piece => ({ pieceId: `s.p1.${index}`, sourceId: 's', kind: 'sentence', text, anchor: { kind: 'text', start, end: start + text.length }, by: 'file', sure: 1 });
const mark = (change: Partial<Mark> = {}): Mark => Mark.parse({ markId: 'm', markSetId: 'set', sourceId: 's', pieceIds: ['s.p1.2'], labelId: 'a', anchor: piece(2, '매출은 1,240억').anchor, quote: '매출은 1,240억', reason: '', fields: [], state: 'placed', ...change });

describe('마킹 다시 맞추기', () => {
  const pieces = [piece(1, '앞 글'), piece(2, '매출은 1,240억'), piece(3, '뒤 글')];
  it('그대로면 같은 객체다', () => expect(placeMark(mark(), pieces, true)).toMatchObject({ state: 'placed' }));
  it('앞에 글이 더해져 밀리면 따라간다', () => {
    const moved = placeMark(mark(), [piece(1, '새 글'), piece(2, '앞 글'), piece(3, '매출은  1,240억')], true);
    expect([moved.pieceIds, moved.state, moved.anchor]).toEqual([['s.p1.3'], 'placed', piece(3, '매출은  1,240억').anchor]);
  });
  it('글이 바뀌었거나 없어지면 그렇다고 적는다. 덜 읽었으면 기다린다', () => {
    expect(placeMark(mark(), [piece(2, '매출은 1,300억')], true).state).toBe('changed');
    expect(placeMark(mark(), [piece(1, '딴 글')], true).state).toBe('lost');
    expect(placeMark(mark(), [piece(1, '딴 글')], false).state).toBe('placed');
  });
  it('여러 조각의 자리를 하나로 모은다', () => expect(joinAnchors([piece(1, '하나'), piece(2, '둘')])).toEqual({ kind: 'text', start: 100, end: 201 }));
});

describe('판정 검사', () => {
  const claim = Claim.parse({ claimId: 'c', taskId: 't', target: { uri: 'a.md', label: '' }, quote: '매출은 1,240억이다', text: '2025년 매출은 1,240억이다', needs: true, why: '숫자', blanks: [{ name: '숫자', state: 'empty' }], state: 'open' });
  const viewing = { viewingId: 'v', taskId: 't', agentId: 'judge', sourceId: 's', pages: [1], pieceIds: ['s.p1.2'], at: 0 };
  const good = Verdict.parse({ verdictId: 'x', claimId: 'c', result: 'supported', viewingIds: ['v'], markIds: ['m'], comparisons: [{ name: '숫자', claimSays: '1240억', sourceSays: '1,240억', same: true }], reason: '숫자가 같다', agentId: 'judge' });
  const check = (change: Partial<Verdict> = {}, marks: Mark[] = [mark()], viewings = [viewing]) => checkVerdict({ verdict: { ...good, ...change }, claim, viewings, marks, agentId: 'judge', taskId: 't' }).map((problem) => problem.note);

  it('다 맞으면 지난다', () => expect(check()).toEqual([]));
  it('숫자의 쉼표와 0은 같은 것으로 본다', () => {
    expect(missingNumbers('1240과 12.50', '1,240 그리고 12.5')).toEqual([]);
    expect(missingNumbers('1241', '1,240')).toEqual(['1241']);
  });
  it('직접 열지 않았으면 떨어진다', () => {
    expect(check({}, [mark()], [{ ...viewing, agentId: 'other' }]).join()).toContain('이 에이전트가 연 것이 아닙니다');
    expect(check({ viewingIds: ['v', '지어냄'] }).join()).toContain('없는 열람 번호');
    expect(check({}, [mark({ sourceId: 'other' })]).join()).toContain('연 원문의 것이 아닌');
  });
  it('짚은 것이 없으면 뒷받침됐다고 할 수 없고, 못 찾았다고는 할 수 있다', () => {
    expect(check({ markIds: [] }, []).join()).toContain('짚은 근거 없이는');
    expect(check({ result: 'not_found', markIds: [], comparisons: [], viewingIds: [] }, [], [])).toEqual([]);
  });
  it('지어낸 숫자와 빠뜨린 빈칸을 잡는다', () => {
    expect(check({ comparisons: [{ name: '숫자', claimSays: '1240억', sourceSays: '1,250억', same: true, how: null }] }).join()).toMatch(/짚은 글에 없는 숫자입니다: 1250.*숫자가 다른데/);
    expect(check({ comparisons: [{ name: '때', claimSays: '2025년', sourceSays: null, same: false, how: null }], result: 'partial' }).join()).toContain('빈칸을 견주지');
    expect(check({ comparisons: [{ name: '숫자', claimSays: '1240억', sourceSays: null, same: false, how: null }] }).join()).toContain('뒷받침됨');
  });
});

describe('범위', () => {
  const request = (change: object) => TaskRequest.parse({ taskId: 't', conversationId: 'c', prompt: 'x', context: [], openDocuments: [], snapshotIds: [], previousReview: [], resume: false, scope: { uris: ['보고'], sourceIds: [], web: 'off' }, permission: 'ask', allowed: [], limits: { minutes: 1, rounds: 1 }, ...change });
  const item = (uri: string, role: string) => ({ id: uri, kind: 'document', role, target: { uri, label: uri }, preview: uri });
  it('맡긴 폴더와 붙인 것만 본다', () => {
    const scope = new ToolScope(request({ context: [item('밖/a.md', 'reference')] }), [], false);
    expect([scope.canRead('보고/a.md'), scope.canRead('밖/a.md'), scope.canRead('밖/b.md'), scope.canRead('보고서.md')]).toEqual([true, true, false, false]);
    expect(() => scope.requireRead('보고/../밖/b.md')).toThrow('밖');
  });
  it('쓰임이 고칠 수 있는지를 정한다', () => {
    const scope = new ToolScope(request({ context: [item('보고/확인.md', 'verify'), item('보고/본보기.md', 'reference')] }), [], false);
    expect(() => scope.requireEdit('보고/확인.md', { onlyAdds: false })).toThrow('본문은');
    scope.requireEdit('보고/확인.md', { onlyAdds: true });
    expect(() => scope.requireEdit('보고/본보기.md', { onlyAdds: false })).toThrow('참고');
    scope.requireEdit('보고/새것.md', { onlyAdds: false });
    expect(() => new ToolScope(request({}), [], true).requireEdit('보고/a.md', { onlyAdds: true })).toThrow('보조');
    expect(() => new ToolScope(request({ permission: 'read_only' }), [], false).requireEdit('보고/a.md', { onlyAdds: true })).toThrow('읽기만');
  });
});
