import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { askedWorks, callHost, launchApp, until, type RunningApp } from './app';

// 영역 메모와 서재가 AI에게 닿는지. 흉내 모델은 물음에 적힌 `!답 …`을 그대로 답하므로, 답이 나오면 그 글이 전해진 것이다
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp(
    {
      '글.md': '# 글\n\n고객은 늘었다.\n\n## 시장\n\n시장은 넓다.\n\n마친다.\n',
      '조사.md': '!답 서재에서 온 글이다.\n',
      '볼트.md': '!답 볼트에서 온 글이다.\n',
      '그림.png': PIXEL,
      '생각.outline': JSON.stringify({ version: '1.0.0', id: 'think', title: '생각', rootNodes: [{ id: 'aaa1', text: '첫 생각', children: [] }, { id: 'aaa2', text: '둘째 [[조사]]', children: [{ id: 'aaa3', text: '딸린 생각', children: [] }] }] }),
    },
    { plan: null, args: ['--agent-provider=scripted'] },
  );
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-notes.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});

const saved = (name = '글.md') => readFileSync(join(app.vault, name), 'utf8');
const file = (name: RegExp) => app.page.getByRole('treeitem', { name });
const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const picked = () => app.page.getByRole('toolbar', { name: '고른 글' });
const side = () => app.page.getByRole('complementary', { name: '글 옆의 칸' });
const card = () => side().locator('.sn-panel li[data-open]');
const popup = () => app.page.getByRole('dialog', { name: /^메모:/ });
const line = (number: number) => popup().getByRole('textbox', { name: `지침 ${number}` });
const pin = (number: number) => app.page.getByRole('button', { name: new RegExp(`^노트 ${number}:`) });
const ghost = () => app.page.locator('.dd-inline-suggestion');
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
const endOf = async (text: string) => {
  await editor().getByText(text).click();
  await app.page.keyboard.press('End');
};
const suggestAt = async (text: string) => {
  await endOf(text);
  await app.page.keyboard.press('Alt+Shift+\\');
};
const drop = async () => {
  await app.page.keyboard.press('Escape');
  await ghost().waitFor({ state: 'detached' });
};
const showSide = async (tab: string) => {
  if ((await side().count()) === 0) await app.page.getByRole('button', { name: '글 옆의 칸' }).click();
  await side().getByRole('tab', { name: tab }).click();
};

it('무료: 노트는 안내만 하고, 본체도 막는다', async () => {
  await signIn('무료');
  await openText();
  await showSide('노트');
  await side().getByText('베이직부터 됩니다').waitFor();
  await endOf('고객은 늘었다.');
  await app.page.keyboard.press('Alt+\\');
  await app.page.locator('.app-upgrade').getByText('「베이직」부터').waitFor();
  await app.page.locator('.app-upgrade').getByRole('button', { name: '닫기', exact: true }).click();
  expect(await popup().count()).toBe(0);
  await expect(callHost(app.page, 'workbench.notes.save', { records: [{ noteId: 'n', uri: '글.md', title: '몰래', text: '- 글', createdAt: 1, updatedAt: 1 }] })).rejects.toThrow(/베이직부터/);
});

it('베이직: Alt+\\로 창을 열어 불릿으로 적고, 자료를 칩으로 끼운다', async () => {
  await signIn('베이직');
  await openText();
  await showSide('노트');
  await side().getByText('아직 등록된 메모가 없습니다.').waitFor();
  await endOf('고객은 늘었다.');
  await app.page.keyboard.press('Alt+\\');
  await popup().getByText('L3 빈칸 메모').waitFor();
  // 창이 뜨면 바로 쓸 수 있다
  await app.page.keyboard.type('늘어난 까닭');
  await app.page.keyboard.press('Enter');
  await app.page.keyboard.press('Tab');
  await app.page.keyboard.type('/볼트');
  await popup().getByRole('option', { name: /볼트\.md/ }).click();
  await line(2).locator('.sn-chip').getByText('볼트.md').waitFor();
  await app.page.keyboard.type('참고');
  expect(await popup().locator('[data-bullet]').nth(1).getAttribute('style')).toContain('16px');
  await popup().locator('.sn-given').getByText('볼트.md').waitFor();
  await app.page.screenshot({ path: 'out/e2e/notes-popup.png' });
});

it('생성하면 메모가 남고, 끼운 자료로 회색 제안이 뜬다. 번호와 카드가 생긴다', async () => {
  await popup().getByRole('button', { name: '생성' }).click();
  await until(async () => expect(await ghost().innerText()).toContain('볼트에서 온 글이다.'));
  await popup().waitFor({ state: 'detached' });
  await app.page.getByRole('group', { name: '이어 쓰기 제안' }).getByRole('button', { name: '수락' }).click();
  await until(() => expect(saved()).toContain('고객은 늘었다. 볼트에서 온 글이다.'));
  await pin(1).waitFor();
  await side().getByRole('tab', { name: '노트 (1)' }).waitFor();
  await card().getByRole('button', { name: '늘어난 까닭' }).waitFor();
  await card().getByText('2줄').waitFor();
  await card().getByRole('list', { name: '볼트 소스' }).getByRole('checkbox', { name: '볼트.md 참고 포함' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/notes-card.png' });
  await until(async () => expect((await askedWorks(app.page, '이어 쓰기'))[0]).toEqual({ title: expect.stringMatching(/^메모 「/), status: 'done' }));
});

it('서재에서 체크한 자료만 전해지고, 채팅의 볼 것에도 나온다', async () => {
  await side().getByRole('tab', { name: '서재' }).click();
  await side().getByRole('button', { name: '자료 더하기' }).click();
  await app.page.getByRole('menuitem', { name: '작업 폴더에서' }).click();
  await side().getByRole('group').getByRole('button', { name: /조사/ }).click();
  await side().getByRole('button', { name: '닫기', exact: true }).click();
  await suggestAt('고객은 늘었다.');
  await until(async () => expect(await ghost().innerText()).toContain('서재에서 온 글이다.'));
  await drop();
  const chip = app.page.getByRole('button', { name: /^서재: / });
  if ((await chip.count()) === 0) await app.page.getByRole('button', { name: 'AI 채팅' }).last().click();
  await app.page.getByRole('button', { name: '서재: 서재 1개' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/library-context.png' });
  await side().getByRole('checkbox', { name: '조사: AI 근거로' }).click();
  await app.page.getByRole('button', { name: '서재: 서재 0개' }).waitFor();
  await suggestAt('마친다.');
  await app.page.waitForTimeout(1500);
  expect(await ghost().count() === 0 || !(await ghost().innerText()).includes('서재에서 온')).toBe(true);
});

it('카드에서 체크한 자료만 읽는다. 더한 자료는 지침을 건드리지 않는다', async () => {
  await showSide('노트');
  await card().getByRole('button', { name: '자료 추가' }).click();
  await app.page.getByRole('menuitem', { name: /볼트 파일에서 추가/ }).click();
  await card().getByRole('textbox', { name: '볼트에서 파일 찾기' }).fill('그림');
  await card().getByRole('option', { name: /그림\.png/ }).click();
  await card().getByRole('checkbox', { name: '그림.png 참고 포함' }).waitFor();
  await card().getByText('2줄').waitFor();
  // 서재에 담긴 것도 처음엔 켜져 있다
  await card().getByRole('list', { name: '라이브러리 소스' }).getByRole('checkbox', { name: '조사 참고 포함' }).waitFor();
  await card().getByText('3/3').waitFor();
  await card().getByRole('button', { name: /모두 해제/ }).click();
  await card().getByText('0/3').waitFor();
  await card().getByRole('checkbox', { name: '조사 참고 포함' }).click();
  await card().getByText('1/3').waitFor();
  await card().getByRole('button', { name: '이 출처로 생성' }).click();
  await until(async () => expect(await ghost().innerText()).toContain('서재에서 온 글이다.'));
  expect(await ghost().innerText()).not.toContain('볼트에서');
  await drop();
  // 글이 없는 그림은 읽은 척하지 않고 뺀 것을 알린다
  await card().getByRole('checkbox', { name: '그림.png 참고 포함' }).click();
  await card().getByRole('button', { name: '이 출처로 생성' }).click();
  await app.page.getByText('읽지 못한 자료 1개는 빼고 씁니다').waitFor();
  await until(async () => expect(await ghost().innerText()).toContain('서재에서 온 글이다.'));
  await drop();
  await card().getByRole('checkbox', { name: '그림.png 참고 포함' }).click();
});

it('카드의 지침과 본문의 창이 같은 글이다. 줄을 골라 지우고, 칩을 뺀다', async () => {
  await card().getByRole('button', { name: /지침 · 메모/ }).click();
  await pin(1).click();
  await line(1).click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type('은');
  await until(async () => expect(await card().getByRole('textbox', { name: '지침 1' }).innerText()).toBe('늘어난 까닭은'));
  await app.page.keyboard.press('Enter');
  await app.page.keyboard.type('가');
  await app.page.keyboard.press('Enter');
  await app.page.keyboard.type('나');
  await app.page.keyboard.press('Shift+ArrowUp');
  expect(await popup().locator('[data-picked]').count()).toBe(2);
  await app.page.keyboard.press('Backspace');
  await until(async () => expect(await popup().locator('[data-bullet]').count()).toBe(2));
  await popup().getByRole('button', { name: '볼트.md 빼기' }).click();
  await until(async () => expect(await card().locator('.sn-chip').count()).toBe(0));
  await file(/^그림/).dragTo(line(2));
  await popup().locator('.sn-chip').getByText('그림.png').waitFor();
  // 메모가 받았으면 문서를 덮는 놓을 자리는 남지 않는다
  expect(await app.page.locator('.dv-drop-target-anchor:visible').count()).toBe(0);
  await app.page.keyboard.press('Escape');
  await popup().waitFor({ state: 'detached' });
});

it('크게 보면 끼운 자료가 그림으로 보이고, 빼면 지침에서도 빠진다', async () => {
  await card().getByRole('button', { name: '전체 화면으로 펼치기' }).click();
  const large = side().locator('.sn-large');
  const referenced = large.getByRole('region', { name: '프롬프트에 포함된 자료' });
  await referenced.getByRole('button', { name: '그림.png 열기' }).click();
  await app.page.getByRole('dialog').getByRole('img', { name: '그림.png' }).waitFor();
  await app.page.keyboard.press('Escape');
  await app.page.screenshot({ path: 'out/e2e/notes-large.png' });
  await referenced.getByRole('button', { name: '그림.png 지침에서 빼기' }).click();
  await referenced.waitFor({ state: 'detached' });
  await large.getByRole('button', { name: '영역 메모' }).click();
  await card().waitFor();
});

it('고른 글에 이미 메모가 있으면 「메모 열기」가 된다. +는 커서 줄에 새 메모를 만든다', async () => {
  await editor().getByText('고객은 늘었다.').click({ clickCount: 3 });
  await picked().getByRole('button', { name: '메모 열기' }).click();
  await editor().getByText('마친다.').click({ clickCount: 3 });
  await picked().getByRole('button', { name: '빈칸 채우기' }).waitFor();
  await endOf('마친다.');
  await side().getByRole('button', { name: '새 메모' }).click();
  await pin(2).waitFor();
  await side().getByRole('tab', { name: '노트 (2)' }).waitFor();
  await popup().getByRole('button', { name: '닫기' }).click();
});

it('완료하면 번호가 사라지고 히스토리로, 다시 열거나 지운다', async () => {
  await card().getByRole('button', { name: '완료 처리' }).click();
  await pin(2).waitFor({ state: 'detached' });
  await side().getByRole('button', { name: /완료된 메모 히스토리/ }).click();
  const history = side().getByRole('region', { name: '완료된 메모' });
  await history.getByText(/^L\d+ · \d{4}-\d{2}-\d{2}$/).waitFor();
  await history.getByRole('button', { name: '다시 열기' }).click();
  await pin(2).waitFor();
  await card().getByRole('button', { name: '완료 처리' }).click();
  await side().getByRole('button', { name: /완료된 메모 히스토리/ }).click({ trial: true });
  if ((await history.getByRole('button', { name: '영구 삭제' }).count()) === 0) await side().getByRole('button', { name: /완료된 메모 히스토리/ }).click();
  await app.page.screenshot({ path: 'out/e2e/notes-history.png' });
  await history.getByRole('button', { name: '영구 삭제' }).click();
  await history.waitFor({ state: 'detached' });
});

it('빈 줄에서 창을 비워 둔 채 다시 누르면 메모 없이 바로 이어 쓴다', async () => {
  await endOf('마친다.');
  await app.page.keyboard.press('Enter');
  await app.page.keyboard.press('Alt+\\');
  await popup().waitFor();
  await app.page.keyboard.press('Alt+\\');
  await popup().waitFor({ state: 'detached' });
  await side().getByRole('tab', { name: '노트 (1)' }).waitFor();
  await app.page.keyboard.press('Escape');
});

it('아웃라인: 불릿의 단추로 메모를 열고, 생성하면 하위 불릿으로 들어간다', async () => {
  await file(/^생각/).click();
  const outline = app.page.locator('.dd-outline:visible');
  await outline.getByText('딸린 생각').hover();
  await app.page.getByRole('button', { name: '이 불릿에 메모' }).click();
  await popup().getByText('딸린 생각').waitFor();
  await app.page.keyboard.type('더 풀어 쓰기 /볼트');
  await popup().getByRole('option', { name: /볼트\.md/ }).click();
  await popup().getByRole('button', { name: '생성' }).click();
  await until(async () => expect(await outline.locator('[data-row-id]').allInnerTexts()).toHaveLength(4));
  await until(() => expect(JSON.parse(saved('생각.outline')).rootNodes[1].children[0]).toMatchObject({ text: '딸린 생각', children: [{ text: expect.stringMatching(/^(볼트|서재)에서 온 글이다\.$/) }] }));
  await pin(1).waitFor();
  await showSide('노트');
  await app.page.screenshot({ path: 'out/e2e/notes-outline.png' });
  await outline.getByText('첫 생각').hover();
  await app.page.getByRole('button', { name: '이 불릿에 댓글' }).click();
  await app.page.getByRole('dialog', { name: '새 댓글' }).getByText('첫 생각').waitFor();
  await app.page.keyboard.press('Escape');
  await until(async () => expect((await askedWorks(app.page, '영역 메모'))[0]?.status).toBe('done'));
});

it('아웃라인의 불릿을 지침에 끌어 놓으면 하위까지 들어오고, 링크는 자료 칩이 된다', async () => {
  const outline = app.page.locator('.dd-outline:visible');
  await card().getByRole('button', { name: /지침 · 메모/ }).click();
  const guide = card().getByRole('group', { name: '지침' });
  const row = outline.locator('[data-row-id="aaa2"]');
  await row.hover();
  await row.locator('[draggable="true"]').first().dragTo(guide.getByRole('textbox').last());
  await until(async () => expect(await guide.getByRole('textbox').allInnerTexts()).toEqual([expect.stringMatching(/^더 풀어 쓰기/), expect.stringMatching(/^둘째\s+조사/), '딸린 생각', expect.stringContaining('온 글이다.')]));
  await guide.locator('.sn-chip').filter({ hasText: '조사' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/notes-dragged.png' });
});

it('껐다 켜도 남고, 요금제가 내려가면 읽고 완료하기만 된다', async () => {
  await app.restart();
  await openText();
  await showSide('노트');
  await card().getByRole('button', { name: '늘어난 까닭' }).waitFor();
  await card().getByRole('checkbox', { name: '볼트.md 참고 포함' }).waitFor({ state: 'detached' });
  await signIn('무료');
  await openText();
  await card().getByRole('button', { name: '늘어난 까닭' }).waitFor();
  expect(await side().getByRole('button', { name: '새 메모' }).isDisabled()).toBe(true);
  await card().getByRole('button', { name: /지침 · 메모/ }).click();
  expect(await card().getByRole('textbox', { name: '지침 1' }).getAttribute('contenteditable')).toBe('false');
  await card().getByRole('button', { name: '이 출처로 생성' }).click();
  await app.page.locator('.app-upgrade').getByText('「베이직」부터').waitFor();
  await app.page.screenshot({ path: 'out/e2e/notes-free.png' });
  await app.page.locator('.app-upgrade').getByRole('button', { name: '닫기', exact: true }).click();
  await card().getByRole('button', { name: '완료 처리' }).click();
  await side().getByRole('button', { name: /완료된 메모 히스토리/ }).waitFor();
  expect(app.errors).toEqual([]);
});
