/// <reference lib="dom" />
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { askedWorks, callHost, launchApp, until, type RunningApp } from './app';

// 자료 읽기: 요약, 그림과 표, 질문, 영역. 그리고 글 끝 칸과 뒤로·앞으로
const samples = resolve(import.meta.dirname, '../../../../packages/renderer/dev/samples');
/** 첫 쪽에 셋째 쪽으로 가는 링크와 웹 링크가 있는 PDF */
function linkedPdf(): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] /Annots [6 0 R 7 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] >>',
    '<< /Type /Annot /Subtype /Link /Rect [40 400 200 440] /Border [0 0 1] /Dest [5 0 R /Fit] >>',
    '<< /Type /Annot /Subtype /Link /Rect [40 300 200 340] /Border [0 0 1] /A << /S /URI /URI (https://example.org/) >> >>',
  ];
  let text = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const at = text.length;
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const start = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new TextEncoder().encode(text);
}
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 글\n\n고객은 늘었다. [[조사]]를 본다. [[보고서.pdf#page=2|원문]]\n', '링크.pdf': linkedPdf(), '조사.md': '# 조사\n\n설문 이야기.\n' }, { args: ['--agent-provider=scripted'], copy: { '보고서.pdf': join(samples, 'report.pdf') } });
  // 보낼 곳이 있도록 쓰던 문서를 열어 둔다
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.locator('.app-block-editor [contenteditable="true"]:visible').first().waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-reader.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});
const upgrade = () => app.page.locator('.app-upgrade');
const bar = () => app.page.getByRole('toolbar', { name: '자료 읽기' });
const reader = () => app.page.locator('.app-reader');
const chat = () => app.page.locator('.app-chat');
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const openPdf = async () => {
  await app.page.getByRole('treeitem', { name: /보고서/ }).click();
  await app.page.locator('.app-source .renderer-pdf').waitFor();
  await bar().waitFor();
};

it('무료: 막대의 단추는 모두 안내만 하고, 본체도 막는다', async () => {
  await signIn('무료');
  await openPdf();
  for (const name of [/요약/, /이 자료로 질문/, /고른 글 설명/, /영역 고르기/]) {
    await bar().getByRole('button', { name }).click();
    await upgrade().getByText('「베이직」부터').waitFor();
    if (name.source === '요약') await app.page.screenshot({ path: 'out/e2e/reader-free.png' });
    await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
    await upgrade().waitFor({ state: 'detached' });
  }
  expect(await app.page.locator('.app-region-picker').count()).toBe(0);
  await expect(callHost(app.page, 'workbench.summaries.save', { records: [{ sourceId: 's', sections: [], coverage: 1, createdAt: 1 }] })).rejects.toThrow(/베이직부터/);
});

it('베이직: 줄마다 근거가 달린 요약을 만들고, 근거 없는 줄은 버린다', async () => {
  await signIn('베이직');
  await openPdf();
  const { source } = (await callHost(app.page, 'workbench.source.load', { target: { uri: '보고서.pdf', label: '' } })) as { source: { sourceId: string } };
  const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: source.sourceId })) as { pieces: { text: string; anchor: { parts: { page: number }[] } }[] };
  const last = pieces.length;
  // 흉내 모델은 물음에 적힌 답을 돌려준다. 물음은 자료의 글이므로 첫 조각에 적어 둔다
  await app.page.getByRole('button', { name: /오른쪽 칸/ }).click();
  await app.page.getByRole('tab', { name: '자료' }).click();
  const first = app.page.locator('.app-source-card .app-piece-list li').first();
  await first.getByRole('button').click();
  await first.getByRole('textbox').fill(`!답 # 핵심\\n- 매출이 늘었다 [2]\\n- 근거가 없는 말\\n- 없는 번호를 댄 말 [9999]\\n# 끝\\n- 마지막 이야기 [${last}]`);
  await first.getByRole('textbox').press('Enter');
  await app.page.locator('.app-source-card').getByText('사람이 고침').waitFor();

  await bar().getByRole('button', { name: /요약/ }).click();
  await reader().getByRole('button', { name: '요약하기' }).click();
  await reader().getByText('매출이 늘었다').waitFor();
  expect(await reader().locator('li').count()).toBe(2);
  expect(await reader().locator('h4').allInnerTexts()).toEqual(['핵심', '끝']);
  await app.page.screenshot({ path: 'out/e2e/reader-summary.png' });
  await reader().getByText('마지막 이야기').click();
  await until(async () => expect(await reader().locator('li[aria-current]').innerText()).toContain('마지막 이야기'));
  await until(async () => expect(await askedWorks(app.page, '자료 요약')).toEqual([{ title: expect.stringMatching(/요약$/), status: 'done' }]));
});

it('요약한 줄을 대화에 붙이고, 문서로 보내고, 껐다 켜도 남는다', async () => {
  const line = reader().locator('li').first();
  await line.hover();
  await line.getByRole('button', { name: '이 부분으로 질문하기' }).click();
  await chat().getByText('시험용 가상 자료', { exact: false }).first().waitFor();
  await app.page.getByRole('tab', { name: '요약' }).first().click();
  await line.hover();
  await line.getByRole('button', { name: /보내기/ }).click();
  await app.page.locator('.app-send-menu').getByRole('menuitem', { name: /메모로 저장/ }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/reader-send.png' });
  await app.page.keyboard.press('Escape');
  await app.restart();
  await app.page.getByRole('treeitem', { name: /보고서/ }).waitFor();
  await openPdf();
  await bar().getByRole('button', { name: /요약/ }).click();
  await reader().getByText('매출이 늘었다').waitFor();
});

it('그림과 표: 이름이 붙은 것을 찾거나, 없으면 없다고 말한다', async () => {
  await reader().getByRole('tab', { name: '그림과 표' }).click();
  await until(async () => expect((await reader().locator('li').count()) + (await reader().getByText('찾지 못했습니다').count())).toBeGreaterThan(0));
  await app.page.screenshot({ path: 'out/e2e/reader-figures.png' });
});

it('영역을 끌면 그림이 자료로 들어와 대화에 붙고, Esc로 그만둔다', async () => {
  const picker = app.page.locator('.app-region-picker');
  await bar().getByRole('button', { name: /영역 고르기/ }).click();
  await picker.waitFor();
  await app.page.keyboard.press('Escape');
  await picker.waitFor({ state: 'detached' });
  await bar().getByRole('button', { name: /영역 고르기/ }).click();
  const box = (await picker.boundingBox())!;
  await app.page.mouse.move(box.x + box.width / 2 - 80, box.y + 120);
  await app.page.mouse.down();
  await app.page.mouse.move(box.x + box.width / 2 + 80, box.y + 220, { steps: 4 });
  await app.page.screenshot({ path: 'out/e2e/reader-region.png' });
  await app.page.mouse.up();
  await chat().getByText(/보고서\.pdf의 일부/).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/reader-region-chat.png' });
});

it('PDF에서 글을 골라 설명을 부탁하면 그 글이 붙어 간다', async () => {
  await openPdf();
  const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: ((await callHost(app.page, 'workbench.source.load', { target: { uri: '보고서.pdf', label: '' } })) as { source: { sourceId: string } }).source.sourceId })) as { pieces: { text: string; anchor: { parts: { page: number; region: { x: number; y: number; width: number; height: number } }[] } }[] };
  await bar().getByRole('button', { name: /고른 글 설명/ }).click();
  await app.page.getByText('설명할 글을 먼저 고르세요').first().waitFor();
  const { region } = pieces.find((piece) => piece.anchor.parts[0]?.page === 1)!.anchor.parts[0]!;
  const page = (await app.page.locator('.app-source .renderer-stage img:visible, .app-source .renderer-stage canvas:visible').first().boundingBox())!;
  const y = page.y + (region.y + region.height / 2) * page.height;
  await app.page.mouse.move(page.x + region.x * page.width + 1, y);
  await app.page.mouse.down();
  await app.page.mouse.move(page.x + (region.x + region.width) * page.width - 1, y, { steps: 8 });
  await app.page.mouse.up();
  // 고른 글은 놓은 뒤에 읽어 온다
  await app.page.waitForTimeout(400);
  await app.page.screenshot({ path: 'out/e2e/reader-pick.png' });
  await bar().getByRole('button', { name: /고른 글 설명/ }).click();
  await chat().getByText(/붙인 글이 무슨 뜻인지/).first().waitFor();
});

it('본문의 링크로 원문을 열었다가 뒤로 가면 읽던 본문으로 돌아온다', async () => {
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  const link = app.page.locator('.app-block-editor:visible .dd-wikilink', { hasText: '원문' });
  await link.click();
  await app.page.locator('.app-source .renderer-pdf:visible').waitFor();
  await app.page.keyboard.press('Alt+ArrowLeft');
  await link.waitFor();
});

it('PDF 안의 링크를 누르면 그 쪽으로 가고, 웹 주소는 앱이 맡는다', async () => {
  await app.page.getByRole('treeitem', { name: /링크\.pdf/ }).click();
  const view = app.page.locator('.app-source .renderer-pdf:visible');
  await view.waitFor();
  const links = view.locator('a, [data-link], [role="link"]');
  await until(async () => expect(await links.count()).toBeGreaterThanOrEqual(2));
  await view.getByText('1 / 3').waitFor();
  await links.first().click();
  await view.getByText('3 / 3').waitFor();
});

it('글 끝에 이 문서를 이은 문서가 있고, 뒤로와 앞으로 간다', async () => {
  await app.page.getByRole('treeitem', { name: /^조사/ }).click();
  const end = app.page.getByRole('region', { name: '글 끝의 이 문서를 이은 문서' });
  await end.getByRole('button', { name: /글/ }).waitFor();
  await app.page.locator('.app-block-editor:visible [contenteditable="true"]').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/document-end.png' });
  await end.getByRole('button', { name: /글/ }).click();
  const title = () => app.page.locator('.app-block-editor:visible h1, .app-block-editor:visible [data-content-type="heading"]').first().innerText();
  await until(async () => expect(await title()).toBe('글'));
  await app.page.getByRole('button', { name: '뒤로', exact: true }).first().click();
  await until(async () => expect(await title()).toBe('조사'));
  await app.page.keyboard.press('Alt+ArrowRight');
  await until(async () => expect(await title()).toBe('글'));
  expect(app.errors).toEqual([]);
});
