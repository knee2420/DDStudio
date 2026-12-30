import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 대화를 거치지 않고 문서에서 바로 시킨 일도 「작업」에 보인다. 모델만 흉내 낸다
const answer = (text: string) => `!답 {"text":"${text}","changes":[{"what":"수를 밝힘","why":"더 또렷함"}]}`;
const far = Array.from({ length: 60 }, (_, n) => `줄 ${n + 1}`).join('\n\n');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp(
    {
      '빠름.md': `${answer('고객은 두 배로 늘었다.')}\n\n고객은 늘었다.\n\n${far}\n`,
      '느림.md': `!늦게 60000\n\n${answer('안 됩니다')}\n\n매출은 줄었다.\n`,
      '실패.md': '!실패 모델이 답하지 않았습니다\n\n비용은 그대로다.\n',
      '제안.md': '!답 그래서 비용을 줄였다.\n\n시장은\n',
    },
    { args: ['--agent-provider=scripted'] },
  );
  await app.page.getByRole('treeitem', { name: /^빠름/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-askedWork.png' }), console.error(app.errors.join('\n').slice(0, 3000)))));

const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const edit = () => app.page.getByRole('dialog', { name: 'AI 편집' });
const list = () => app.page.locator('.app-tasks');
const group = (name: string) => list().getByRole('region', { name, exact: true });
const row = (where: string, title: string) => group(where).getByRole('article').filter({ hasText: title });
const shot = (name: string) => app.page.screenshot({ path: `out/e2e/askedWork-${name}.png` });
const saved = (name: string) => readFileSync(join(app.vault, name), 'utf8');
const showList = async () => {
  if (!(await list().isVisible())) await app.page.getByRole('button', { name: /^작업(?! 폴더)/ }).first().click();
  await list().waitFor();
};
const open = async (name: string) => {
  const tree = app.page.getByRole('treeitem', { name: new RegExp(`^${name}`) });
  if (!(await tree.isVisible())) await app.page.getByRole('button', { name: /^파일/ }).first().click();
  await tree.click();
  await app.page.getByRole('tab', { name: new RegExp(name), selected: true }).first().waitFor();
  await editor().waitFor();
};
const askEdit = async (text: string, instruction: string) => {
  await editor().getByText(text, { exact: true }).click({ clickCount: 3 });
  await app.page.getByRole('toolbar', { name: '고른 글' }).getByRole('button', { name: 'AI 편집' }).click();
  await edit().getByRole('textbox').fill(instruction);
  await edit().getByRole('button', { name: '실행', exact: true }).click();
};

it('AI 편집이 도는 동안 「하는 중」에 보이고, 거기서 멈추면 문서의 창도 멈춘다', async () => {
  await open('느림');
  await showList();
  await askEdit('매출은 줄었다.', '숫자를 넣어 줘');
  await row('하는 중', '숫자를 넣어 줘').getByText('AI 편집', { exact: true }).waitFor();
  await edit().getByText(/고치는 중/).last().waitFor();
  await shot('running');
  await row('하는 중', '숫자를 넣어 줘').getByRole('button', { name: /멈추기$/ }).click();
  await row('끝남', '숫자를 넣어 줘').getByText('멈춤', { exact: true }).waitFor();
  await edit().getByRole('textbox').waitFor();
  expect(saved('느림.md')).toContain('매출은 줄었다.');
  await shot('stopped');
});

it('문서의 창에서 중지하거나 닫아도 목록이 따라온다', async () => {
  for (const [title, stop] of [['창에서 중지', '중지'], ['창을 닫음', '닫기']] as const) {
    if (!(await edit().isVisible())) await askEdit('매출은 줄었다.', title);
    else {
      await edit().getByRole('textbox').fill(title);
      await edit().getByRole('button', { name: '실행', exact: true }).click();
    }
    await row('하는 중', title).waitFor();
    await edit().getByRole('button', { name: stop, exact: true }).click();
    await row('끝남', title).getByText('멈춤', { exact: true }).waitFor();
  }
});

it('끝나면 「끝남」에 남고, 누르면 바뀐 그 자리로 간다. 되돌린 뒤에는 처음 글로 간다', async () => {
  await open('빠름');
  await showList();
  await askEdit('고객은 늘었다.', '수를 넣어 줘');
  await edit().getByText('수를 밝힘').waitFor();
  await row('끝남', '수를 넣어 줘').getByText('됨', { exact: true }).waitFor();
  await shot('done');
  const go = row('끝남', '수를 넣어 줘').getByRole('button', { name: '빠름의 시킨 자리로 가기' });
  const comesTo = async (text: string) => {
    await editor().getByText('줄 60', { exact: true }).scrollIntoViewIfNeeded();
    const target = editor().getByText(text, { exact: true });
    await until(async () => expect(await target.evaluate((element) => element.getBoundingClientRect().bottom < 0)).toBe(true));
    await go.click();
    await until(async () => expect(await target.evaluate((element) => element.getBoundingClientRect().top > 0)).toBe(true));
  };
  await comesTo('고객은 두 배로 늘었다.');
  await shot('place');
  await editor().getByText('고객은 두 배로 늘었다.', { exact: true }).waitFor();
  await edit().getByRole('button', { name: '실행 취소' }).click();
  await editor().getByText('고객은 늘었다.', { exact: true }).waitFor();
  await edit().getByRole('button', { name: '취소', exact: true }).click();
  await comesTo('고객은 늘었다.');
  // 다른 문서를 보고 있어도 그 문서를 연다
  await open('실패');
  await showList();
  await go.click();
  await app.page.getByRole('tab', { name: /빠름/, selected: true }).first().waitFor();
});

it('실패하면 까닭이 남는다', async () => {
  await open('실패');
  await showList();
  await askEdit('비용은 그대로다.', '줄여 줘');
  await row('끝남', '줄여 줘').getByText('안 됨', { exact: true }).waitFor();
  await row('끝남', '줄여 줘').locator('.app-task-title').click();
  await app.page.locator('.app-task-tab').getByText('모델이 답하지 않았습니다').waitFor();
  await shot('failed');
});

it('부탁한 이어 쓰기도 보인다', async () => {
  await open('제안');
  await showList();
  await editor().getByText('시장은', { exact: true }).click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.press('Alt+Shift+\\');
  await app.page.locator('.dd-inline-suggestion').waitFor();
  await row('끝남', '이어 쓸 글 제안').getByText('됨', { exact: true }).waitFor();
  await app.page.keyboard.press('Escape');
});

it('창을 새로 읽으면 하던 일이 「하는 중」으로 남지 않는다', async () => {
  await open('느림');
  await showList();
  await askEdit('매출은 줄었다.', '새로 읽기 전');
  await row('하는 중', '새로 읽기 전').waitFor();
  await app.page.reload();
  await app.page.getByRole('treeitem').or(list()).first().waitFor();
  await showList();
  await row('끝남', '새로 읽기 전').getByText('멈춤', { exact: true }).waitFor();
  expect(await group('하는 중').count()).toBe(0);
  expect(app.errors.filter((error) => !/ERR_ABORTED/.test(error))).toEqual([]);
});
