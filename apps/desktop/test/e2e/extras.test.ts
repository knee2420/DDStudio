import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import type { Locator } from 'playwright';
import { callHost, launchApp, until, type RunningApp } from './app';

// 여러 칸을 오가는 작은 손길: 자료 부르기, 끌어 놓기, PDF 위의 댓글, 답 평가, 읽기 보기
const samples = resolve(import.meta.dirname, '../../../../packages/renderer/dev/samples');
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp(
    { '글.md': '# 글\n\n고객은 늘었다.\n\n시장은 좁다.\n', '받침.md': '# 받침\n\n!답 {"text":"고객은 셋이다.","changes":[]}\n', '그림.png': PIXEL, '생각.outline': JSON.stringify({ version: '1.0.0', id: 'think', title: '생각', rootNodes: [{ id: 'aaa1', text: '첫 생각', children: [] }, { id: 'aaa2', text: '둘째 생각', children: [] }] }) },
    { args: ['--agent-provider=scripted'], copy: { '보고서.pdf': join(samples, 'report.pdf') } },
  );
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-extras.png' });
  console.error(app.errors.join('\n').slice(0, 3000), JSON.stringify(saved()));
});
const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const picked = () => app.page.getByRole('toolbar', { name: '고른 글' });
const upgrade = () => app.page.locator('.app-upgrade');
const side = () => app.page.getByRole('complementary', { name: '글 옆의 칸' });
const chat = () => app.page.locator('.app-chat');
const file = (name: RegExp) => app.page.getByRole('treeitem', { name });
const popup = (name: string) => app.page.getByRole('dialog', { name, exact: true });
const saved = (name = '글.md') => readFileSync(join(app.vault, name), 'utf8');
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const openText = async () => {
  await file(/^글/).click();
  await editor().waitFor();
};
const pick = (text: string) => editor().getByText(text).click({ clickCount: 3 });
const openSide = async (tab: string) => {
  if ((await side().count()) === 0) await app.page.getByRole('button', { name: '글 옆의 칸' }).click();
  await side().getByRole('tab', { name: tab }).click();
};
const blocked = async () => {
  await upgrade().getByText('「베이직」부터').waitFor();
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await upgrade().waitFor({ state: 'detached' });
};
/** 글의 오른쪽 끝에 놓는다 */
const dropAfter = async (from: Locator, text: string) => {
  const target = editor().getByText(text);
  const box = (await target.boundingBox())!;
  const end = { x: box.x + box.width - 1, y: box.y + box.height / 2 };
  // 줄 끝에는 시킨 일의 이름표가 있을 수 있다. 사람처럼 끌고 와야 이름표가 비켜 준다
  await from.hover();
  await app.page.mouse.down();
  await app.page.mouse.move(end.x - 40, end.y, { steps: 8 });
  await app.page.mouse.move(end.x, end.y, { steps: 4 });
  await app.page.mouse.up();
};

it('무료: PDF 댓글은 안내만 하고, 읽기 보기와 단어 수는 된다', async () => {
  await signIn('무료');
  await file(/보고서/).click();
  await app.page.locator('.app-source .renderer-pdf').waitFor();
  await app.page.getByRole('toolbar', { name: '원문의 댓글' }).getByRole('button', { name: /댓글/ }).click();
  await blocked();
  await openText();
  await app.page.locator('.app-block-editor:visible').getByText(/^5 단어/).waitFor();
  await pick('고객은 늘었다.');
  await app.page.locator('.app-block-editor:visible').getByText(/2 단어/).waitFor();
  await app.page.getByRole('button', { name: '읽기 보기' }).click();
  await app.page.locator('.app-block-editor [contenteditable="false"]:visible').first().waitFor();
  await file(/^받침/).click();
  await app.page.locator('.app-block-editor [contenteditable="false"]:visible').getByText('받침').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/extras-reading.png' });
  await app.page.keyboard.press('Control+E');
  await editor().waitFor();
  await expect(callHost(app.page, 'workbench.ratings.save', { records: [{ messageId: 'm', conversationId: 'c', value: 'good', updatedAt: 1 }] })).rejects.toThrow(/베이직부터/);
});

it('베이직: AI 편집 창에서 @로 자료를 붙이면 그 글을 읽고 고친다', async () => {
  await signIn('베이직');
  await openText();
  await pick('고객은 늘었다.');
  await picked().getByRole('button', { name: 'AI 편집' }).click();
  const edit = popup('AI 편집');
  await edit.getByRole('textbox').pressSequentially('@받침');
  await edit.getByRole('option', { name: /받침/ }).click();
  await edit.getByRole('list', { name: '붙인 자료' }).getByText('받침').waitFor();
  await edit.getByRole('textbox').pressSequentially('수를 넣어 줘');
  await app.page.screenshot({ path: 'out/e2e/extras-edit-material.png' });
  await edit.getByRole('button', { name: '실행', exact: true }).click();
  await until(() => expect(saved()).toContain('고객은 셋이다.'));
  await edit.getByRole('button', { name: '완료' }).click();
});

it('서재에 체크한 자료는 AI 편집 창에서 끄고 켠다', async () => {
  await openSide('서재');
  await side().getByRole('button', { name: '자료 더하기' }).click();
  await app.page.getByRole('menuitem', { name: '작업 폴더에서' }).click();
  await side().getByRole('textbox', { name: '더할 파일' }).fill('받침');
  await side().getByRole('group', { name: '작업 폴더에서 더하기' }).getByRole('button', { name: /받침/ }).click();
  await side().getByRole('checkbox', { name: /받침: AI 근거로/ }).waitFor();
  await pick('시장은 좁다.');
  await picked().getByRole('button', { name: 'AI 편집' }).click();
  const edit = popup('AI 편집');
  const library = edit.getByRole('button', { name: /^서재 1/ });
  expect(await library.getAttribute('aria-pressed')).toBe('true');
  await library.click();
  await edit.getByRole('textbox').fill('짧게 !답 시장은 작다.');
  await edit.getByRole('button', { name: '실행', exact: true }).click();
  // 서재의 답은 「셋」이다. 껐으니 부탁에 적은 답이 온다
  await until(() => expect(saved()).toContain('시장은 작다.'));
  await edit.getByRole('button', { name: '완료' }).click();
});

it('서재의 줄과 파일 목록의 파일을 본문으로 끌면 그 자리에 들어간다', async () => {
  await dropAfter(side().getByRole('listitem').filter({ hasText: '받침' }).first(), '고객은 셋이다.');
  await until(() => expect(saved()).toMatch(/고객은 셋이다\.\s?\[\[받침\]\]/));
  await dropAfter(file(/^그림/), '시장은 작다.');
  await until(() => expect(saved()).toMatch(/시장은 작다\.\s+!\[그림\]\(그림\.png\)/));
  await app.page.screenshot({ path: 'out/e2e/extras-dropped.png' });
});

it('댓글에 웹 링크와 파일을 붙이고, 격자로 본다', async () => {
  await pick('고객은 셋이다.');
  await picked().getByRole('button', { name: '댓글' }).click();
  const draft = popup('새 댓글');
  await draft.getByRole('button', { name: '자료 붙이기' }).click();
  await app.page.getByRole('menuitem', { name: /웹 링크/ }).click();
  await draft.getByRole('textbox', { name: '붙일 주소' }).fill('https://example.com/video');
  await app.page.keyboard.press('Enter');
  await draft.getByText('example.com/video').waitFor();
  await file(/^그림/).dragTo(draft.locator('form'));
  await draft.getByText('그림.png').waitFor();
  await draft.getByRole('button', { name: '자료를 격자로' }).click();
  await draft.locator('.app-materials[data-view="grid"] img').waitFor();
  await app.page.screenshot({ path: 'out/e2e/extras-comment-grid.png' });
  await draft.getByRole('textbox', { name: '댓글' }).fill('늘어난 까닭');
  await draft.getByRole('button', { name: '달기' }).click();
  await popup('댓글').getByText('그림.png').waitFor();
  await app.page.keyboard.press('Escape');
});

it('답을 평가하면 남고, 답을 끌어 본문에 놓는다', async () => {
  if ((await chat().count()) === 0) await app.page.getByRole('button', { name: 'AI 채팅' }).last().click();
  await chat().locator('textarea.agent-input').fill('끌어 온 답이다.');
  await app.page.keyboard.press('Enter');
  const good = chat().getByRole('button', { name: '좋은 답' });
  await good.click();
  await until(async () => expect(await good.getAttribute('aria-pressed')).toBe('true'));
  const reply = chat().locator('.agent-message[data-role="assistant"]').last();
  await reply.hover();
  await dropAfter(reply.getByRole('button', { name: '답 보내기' }), '# 글'.slice(2));
  await until(() => expect(saved()).toMatch(/글\s*끌어 온 답이다\./));
  const { records } = (await callHost(app.page, 'workbench.ratings.list', {})) as { records: { value: string }[] };
  expect(records.map(({ value }) => value)).toEqual(['good']);
});

it('PDF의 글을 골라 댓글을 달면 그 자리에 표시가 남는다', async () => {
  await file(/보고서/).click();
  const stage = app.page.locator('.app-source:visible .renderer-stage');
  await stage.waitFor();
  const bar = app.page.getByRole('toolbar', { name: '원문의 댓글' });
  // 글이 있는 자리를 찾아 두 번 누른다
  await until(async () => {
    const box = (await stage.boundingBox())!;
    for (const y of [0.12, 0.16, 0.2, 0.24, 0.3]) {
      await app.page.mouse.dblclick(box.x + box.width * 0.35, box.y + box.height * y);
      await bar.getByRole('button', { name: /댓글/ }).click();
      if ((await popup('새 댓글').locator('.app-comment-quote').count()) > 0) return;
      await popup('새 댓글').getByRole('button', { name: '닫기' }).click();
    }
    throw new Error('고른 글이 없음');
  });
  await popup('새 댓글').getByRole('textbox').fill('이 말의 출처는?');
  await app.page.keyboard.press('Enter');
  await stage.getByRole('button', { name: '댓글: 이 말의 출처는?' }).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/extras-pdf-comment.png' });
  await app.page.keyboard.press('Escape');
  await openTextAndBack();
  await stage.getByRole('button', { name: '댓글: 이 말의 출처는?' }).first().click();
  await popup('댓글').getByText('이 말의 출처는?').waitFor();
});
const openTextAndBack = async () => {
  await openText();
  await app.page.getByRole('button', { name: '뒤로' }).first().click();
  await app.page.locator('.app-source:visible .renderer-stage').waitFor();
};

it('PDF를 두 쪽씩, 어두운 종이로 본다', async () => {
  const tools = app.page.getByRole('toolbar', { name: '보기 도구' });
  await tools.getByRole('button', { name: '두 쪽 보기' }).click();
  await until(async () => expect(await tools.getByRole('button', { name: '두 쪽 보기' }).getAttribute('aria-pressed')).toBe('true'));
  await tools.getByRole('button', { name: '어두운 종이' }).click();
  await app.page.locator('.renderer-body[data-dark] .renderer-stage').waitFor();
  await app.page.waitForTimeout(500);
  await app.page.screenshot({ path: 'out/e2e/extras-pdf-spread.png' });
});

it('자료로 붙인 PDF는 글로 바꿔 읽는다', async () => {
  const { text } = (await callHost(app.page, 'workbench.source.text', { uri: '보고서.pdf', sourceId: null })) as { text: string };
  expect(text.length).toBeGreaterThan(50);
  expect(text).not.toContain('%PDF');
  const short = (await callHost(app.page, 'workbench.source.text', { uri: '보고서.pdf', sourceId: null, max: 40 })) as { text: string };
  expect(short.text).toHaveLength(40);
});

it('불릿에도 댓글을 단다', async () => {
  await file(/^생각/).click();
  const outline = app.page.locator('.dd-outline:visible');
  await outline.getByText('둘째 생각').click({ clickCount: 3 });
  await picked().getByRole('button', { name: '댓글' }).click();
  await popup('새 댓글').getByRole('textbox').fill('왜 그런가');
  await app.page.keyboard.press('Enter');
  await app.page.locator('.app-comment-pin').and(app.page.getByRole('button', { name: /왜 그런가/ })).waitFor();
});

it('화면에서 난 오류가 없다', () => {
  expect(app.errors.filter((error) => !/Autofill|ERR_/.test(error))).toEqual([]);
});
