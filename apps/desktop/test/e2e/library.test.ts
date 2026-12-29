import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';

// 인용과 서재. 바깥 학술 검색은 이 컴퓨터의 가짜 서버가 답한다
let app: RunningApp;
let server: Server;
const asked: string[] = [];
const OPENALEX = { results: [
  { display_name: 'Museum visitors', type: 'article', publication_year: 2015, doi: 'https://doi.org/10.1000/ab.1', authorships: [{ author: { display_name: 'John Smith' } }], cited_by_count: 7, open_access: { is_oa: true, oa_url: 'https://example.org/a.pdf' } },
  { display_name: 'Visitor flow', type: 'article', publication_year: 2020, doi: 'https://doi.org/10.1000/ab.2', authorships: [{ author: { display_name: 'Ann Lee' } }], cited_by_count: 2, open_access: { is_oa: false } },
] };
beforeAll(async () => {
  server = createServer((request, response) => {
    asked.push(request.url!);
    response.setHeader('content-type', 'application/json').end(JSON.stringify(request.url!.startsWith('/works?search') ? OPENALEX : { message: { items: [] } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  app = await launchApp({ '글.md': '# 글\n\n관람객은 늘었다.\n\n[[조사]]에 따르면 좋다. 다시 [[조사]]를 본다.\n', '조사.md': '# 조사\n\n고객이 많다.\n', '뼈대.outline': JSON.stringify({ version: '1.0.0', id: 'o', title: '뼈대', rootNodes: [{ id: 'a', text: '생각', children: [] }] }), '기획.outline.md': '# 다른 글\n' }, { plan: null, args: ['--agent-provider=scripted', `--scholar-origin=http://127.0.0.1:${(server.address() as AddressInfo).port}`] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(async () => {
  await app?.close();
  server?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-library.png' });
  console.error(app.errors.join('\n').slice(0, 3000), saved());
});

const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const picked = () => app.page.getByRole('toolbar', { name: '고른 글' });
const upgrade = () => app.page.locator('.app-upgrade');
const search = () => app.page.getByRole('dialog', { name: '인용 찾기' });
const card = () => app.page.getByRole('dialog', { name: '인용', exact: true });
const side = () => app.page.getByRole('complementary', { name: '글 옆의 칸' });
const saved = () => readFileSync(join(app.vault, '글.md'), 'utf8');
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const openText = async () => {
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await editor().waitFor();
};
const pick = (text: string) => editor().getByText(text).click({ clickCount: 3 });
const openSide = async (tab: string) => {
  if ((await side().count()) === 0) await app.page.getByRole('button', { name: '글 옆의 칸' }).click();
  await side().getByRole('tab', { name: tab }).click();
};

it('무료: 인용 찾기와 서재는 안내만 한다. 본체도 막고 바깥에 묻지 않는다', async () => {
  await signIn('무료');
  await openText();
  for (const name of [/인용 찾기/, /서재에 따 두기/]) {
    await pick('관람객은 늘었다.');
    await picked().getByRole('button', { name }).click();
    await upgrade().getByText('「베이직」부터').waitFor();
    await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
    await upgrade().waitFor({ state: 'detached' });
  }
  await openSide('서재');
  await side().getByText('베이직부터 됩니다').waitFor();
  await app.page.screenshot({ path: 'out/e2e/library-free.png' });
  await expect(callHost(app.page, 'workbench.citations.search', { query: 'museum', openAccessOnly: false })).rejects.toThrow(/베이직부터/);
  const base = { title: 't', createdAt: 1, updatedAt: 1 };
  await expect(callHost(app.page, 'workbench.citations.save', { records: [{ ...base, citationId: 'c', kind: 'book', origin: 'manual' }] })).rejects.toThrow(/베이직부터/);
  await expect(callHost(app.page, 'workbench.library.save', { records: [{ ...base, documentSourceId: 'd', uri: '글.md', kind: 'web' }] })).rejects.toThrow(/베이직부터/);
  expect(asked).toEqual([]);
});

it('베이직: 고른 글로 찾고, 차례와 거르기를 바꾸고, 본문에 넣는다', async () => {
  await signIn('베이직');
  await openText();
  await pick('관람객은 늘었다.');
  await picked().getByRole('button', { name: /인용 찾기/ }).click();
  await search().getByText('Museum visitors').waitFor();
  expect(asked[0]).toContain(encodeURIComponent('관람객은 늘었다.'));
  const titles = () => search().locator('article > strong').allInnerTexts();
  expect(await titles()).toEqual(['Museum visitors', 'Visitor flow']);
  await search().getByRole('button', { name: '맞는 차례' }).click();
  expect(await titles()).toEqual(['Visitor flow', 'Museum visitors']);
  await search().getByRole('button', { name: '오픈 액세스' }).click();
  await until(async () => expect(await titles()).toEqual(['Museum visitors']));
  await app.page.screenshot({ path: 'out/e2e/citation-search.png' });
  await app.page.keyboard.press('Escape');
  await search().waitFor({ state: 'detached' });

  await editor().getByText('관람객은 늘었다.').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.press('Control+Shift+C');
  await search().getByRole('searchbox').fill('museum');
  await search().getByRole('article').filter({ hasText: 'Museum visitors' }).getByRole('button', { name: '인용', exact: true }).click();
  await until(() => expect(saved()).toMatch(/관람객은 늘었다\. \[\(Smith, 2015\)\]\(#cite-\w+\)/));
});

it('본문의 인용을 누르면 카드가 뜨고, 표기·쪽·서지를 바꾸면 본문이 바뀐다', async () => {
  await editor().getByText('(Smith, 2015)').click();
  await card().getByText('Museum visitors').waitFor();
  await app.page.screenshot({ path: 'out/e2e/citation-card.png' });
  await card().getByRole('button', { name: '표기 바꾸기' }).click();
  await until(() => expect(saved()).toContain('[Smith (2015)]'));
  await card().getByRole('button', { name: '표기 바꾸기' }).click();
  await until(() => expect(saved()).toContain('[(Smith, 2015)]'));
  await card().getByRole('textbox', { name: '쪽' }).fill('12');
  await card().getByRole('button', { name: '쪽 적기' }).click();
  await until(() => expect(saved()).toMatch(/\[\(Smith, 2015, p\. 12\)\]/));
  await card().getByRole('button', { name: '서지 고치기' }).click();
  await card().getByRole('textbox', { name: '연도' }).fill('2016');
  await card().getByRole('button', { name: '고치기', exact: true }).click();
  await until(() => expect(saved()).toContain('(Smith, 2016, p. 12)'));
  await app.page.keyboard.press('Escape');
  await card().waitFor({ state: 'detached' });
});

it('참고문헌을 넣으면 인용한 것만 적힌다', async () => {
  await app.page.getByRole('button', { name: '더 보기', exact: true }).first().click();
  await app.page.getByRole('menuitem', { name: '참고문헌 넣기' }).click();
  await until(() => expect(saved()).toMatch(/## 참고문헌\n[\s\S]*Smith[\s\S]*2016[\s\S]*Museum visitors/));
  expect(saved()).not.toContain('Visitor flow');
});

it('서재: 본문에 적힌 것이 저절로 나오고, 담고, 쓰인 자리로 가고, 넣는다', async () => {
  await openSide('서재');
  const row = (name: string) => side().getByRole('listitem').filter({ hasText: name });
  await row('조사').waitFor();
  await row('Museum visitors').waitFor();
  expect(await row('조사').getByRole('button', { name: '본문 2곳' }).count()).toBe(1);
  expect(await row('조사').getByRole('checkbox').count()).toBe(0);
  await row('조사').getByRole('button', { name: '조사 더 보기' }).click();
  await app.page.getByRole('menuitem', { name: '서재에 담기' }).click();
  await row('조사').getByRole('checkbox').waitFor();
  await side().getByText('AI가 읽을 근거 1/1').waitFor();
  await row('조사').getByRole('checkbox').click();
  await side().getByText('AI가 읽을 근거 0/1').waitFor();

  await row('조사').hover();
  await until(async () => expect(await app.page.evaluate(() => (globalThis as unknown as { CSS: { highlights: Map<string, Set<unknown>> } }).CSS.highlights.get('app-library')?.size ?? 0)).toBe(2));
  await app.page.screenshot({ path: 'out/e2e/library-side.png' });

  await side().getByRole('button', { name: '자료 더하기' }).click();
  await app.page.getByRole('menuitem', { name: '웹 링크' }).click();
  await side().getByRole('textbox', { name: '웹 주소' }).fill('https://example.org/x');
  await side().getByRole('textbox', { name: '이름' }).fill('예시');
  await side().getByRole('button', { name: '더하기', exact: true }).click();
  await editor().getByText('관람객은 늘었다.').click();
  await app.page.keyboard.press('Home');
  await row('예시').getByRole('button', { name: '예시 넣기' }).click();
  await until(() => expect(saved()).toContain('[예시](https://example.org/x)'));
  await row('예시').getByRole('button', { name: '본문 1곳' }).waitFor();
});

it('에이전트도 논문을 찾아 담는다. 지어낸 번호는 받지 않고, 웹을 끄면 막힌다', async () => {
  const scope = (web: string) => ({ scope: { uris: ['글.md'], sourceIds: [], web } });
  const search = await runScript(app.page, ['citation.search {"query":"visitor flow","why":"관람 동선의 근거"}'], scope('on'));
  expect((await search.end()).activities.map(({ text }) => text)).toEqual(['논문 "visitor flow" · 2편']);
  const off = await runScript(app.page, ['citation.search {"query":"visitor","why":"근거"}', 'citation.attach {"citationIds":["cite_made_up"]}'], scope('off'));
  const { activities } = await off.end();
  expect(activities.map(({ status }) => status).some((status) => status === 'done')).toBe(false);
  // 이미 담은 것은 다시 담아도 하나다
  const { records } = (await callHost(app.page, 'workbench.citations.list', {})) as { records: { citationId: string; title: string }[] };
  const again = await runScript(app.page, [`citation.attach {"citationIds":["${records[0]!.citationId}"]}`], scope('off'));
  expect((await again.end()).activities.map(({ text }) => text)).toEqual([`인용 1개 담음 · ${records[0]!.title}`]);
  expect(((await callHost(app.page, 'workbench.citations.list', {})) as { records: unknown[] }).records).toHaveLength(records.length);
});

it('아웃라인에 담은 인용은 아웃라인 끝의 참고 자료에 나온다', async () => {
  const { records } = (await callHost(app.page, 'workbench.library.list', {})) as { records: Record<string, unknown>[] };
  const { records: citations } = (await callHost(app.page, 'workbench.citations.list', {})) as { records: { citationId: string; title: string }[] };
  await callHost(app.page, 'workbench.library.save', { records: [{ ...records[0], documentSourceId: 'e2e-outline', uri: '뼈대.outline', kind: 'citation', title: citations[0]!.title, citationId: citations[0]!.citationId, fileUri: null }] });
  await app.restart();
  await app.page.getByRole('treeitem', { name: /^뼈대/ }).click();
  const end = app.page.getByRole('region', { name: '참고 자료' });
  await end.getByRole('button', { name: /Museum visitors/ }).waitFor();
  await end.getByRole('button').first().click();
  await side().getByRole('tab', { name: '서재', selected: true }).waitFor();
});

it('껐다 켜도 남고, 요금제가 내려가면 보기만 된다', async () => {
  await app.restart();
  await openText();
  await openSide('서재');
  await side().getByText('AI가 읽을 근거 1/2').waitFor();
  await signIn('무료');
  await openText();
  await side().getByText('AI가 읽을 근거 1/2').waitFor();
  await side().getByRole('button', { name: '자료 더하기' }).click();
  await app.page.getByRole('menuitem', { name: '웹 링크' }).click();
  await side().getByRole('textbox', { name: '웹 주소' }).fill('https://example.org/y');
  await side().getByRole('button', { name: '더하기', exact: true }).click();
  await app.page.getByText(/베이직/).first().waitFor();
  await side().getByText('AI가 읽을 근거 1/2').waitFor();
  expect(app.errors).toEqual([]);
});
