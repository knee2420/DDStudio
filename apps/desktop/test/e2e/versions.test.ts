import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => void (app = await launchApp({ '글.md': '# 제목\n\n처음 글\n', '다른 글.md': '그대로\n', '지울 글.md': '지울 것\n' })));
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: `out/e2e/failed-${task.name.slice(0, 12)}.png` }))));

const disk = (path: string) => readFileSync(join(app.vault, path), 'utf8');
const write = (path: string, text: string) => writeFileSync(join(app.vault, path), text);
const editor = () => app.page.locator('.app-document:visible .bn-editor').first();
const toast = (text: string | RegExp) => app.page.getByText(text).first().waitFor();
const view = (name: string) => app.page.getByRole('button', { name: new RegExp(`^${name}( \\(\\d+\\))?$`) }).first().click();

const changes = () => app.page.locator('.app-changes');
const commits = () => app.page.locator('.app-commits > li');
const commit = async (label: string) => {
  await app.page.getByRole('textbox', { name: '커밋 메시지' }).fill(label);
  await app.page.keyboard.press('Control+Enter');
  await toast(`커밋했습니다 · ${label}`);
};

it('첫 커밋 뒤부터 바뀐 파일이 모이고, Ctrl+S는 기준을 옮기지 않는다', async () => {
  await view('변경 사항');
  await changes().getByText('첫 커밋을 하면').waitFor();
  await commit('시작');
  await changes().getByText('마지막 커밋에서 바뀐 것이 없습니다').waitFor();
  await view('파일');
  await app.page.getByRole('treeitem', { name: '글.md', exact: true }).click();
  await editor().getByText('처음 글').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 그리고 둘째 글');
  await app.page.keyboard.press('Control+s');
  await toast('버전을 저장했습니다 · 버전 1');
  await until(() => expect(disk('글.md')).toContain('둘째 글'));
  await view('변경 사항');
  await changes().getByRole('treeitem', { name: /글\.md/ }).waitFor();
  expect(await commits().count()).toBe(1);
});

it('바뀐 파일이 트리로 보이고, 하나로 이어지는 폴더는 한 줄이고, 지운 파일도 있다', async () => {
  mkdirSync(join(app.vault, '자료/조사'), { recursive: true });
  write('자료/조사/새 글.md', '새로\n');
  write('자료/조사/또 새 글.md', '또 새로\n');
  rmSync(join(app.vault, '지울 글.md'));
  write('다른 글.md', '고침\n');
  await changes().getByRole('treeitem', { name: '자료/조사' }).waitFor();
  const row = (name: RegExp) => changes().getByRole('treeitem', { name });
  await until(async () => expect(await row(/^지울 글/).innerText()).toContain('D'));
  await until(async () => expect(await row(/^새 글/).innerText()).toContain('A'));
  await until(async () => expect(await row(/^다른 글/).innerText()).toContain('M'));
  await until(async () => expect(await changes().locator('.app-count').innerText()).toBe('5'));
  await app.page.screenshot({ path: 'out/e2e/versions-changes.png' });
  // 접어 둔 폴더는 다른 파일이 바뀌어도 접힌 채다
  await changes().getByRole('treeitem', { name: '자료/조사' }).click();
  await until(async () => expect(await row(/^새 글/).count()).toBe(0));
  write('다른 글.md', '또 고침\n');
  write('하나 더.md', '하나 더\n');
  await row(/^하나 더/).waitFor();
  expect(await row(/^새 글/).count()).toBe(0);
  await changes().getByRole('treeitem', { name: '자료/조사' }).click();
  rmSync(join(app.vault, '하나 더.md'));
  await until(async () => expect(await row(/^하나 더/).count()).toBe(0));
  // 바깥 화면은 스크롤을 만들지 않는다
  expect(await app.page.locator('.app-versions').evaluate((element) => element.parentElement!.scrollHeight <= element.parentElement!.clientHeight)).toBe(true);
});

it('누르면 편집기 모양으로 견주고, 되돌리기만 있다', async () => {
  await changes().getByRole('treeitem', { name: /^다른 글/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  await compare.locator('.dd-editor').getByText('그대로').first().waitFor();
  expect(await compare.getByRole('button', { name: /수락|거절/ }).count()).toBe(0);
  await app.page.screenshot({ path: 'out/e2e/versions.png' });
  await compare.getByRole('button', { name: '이 파일 모두 되돌리기' }).click();
  // 그만두면 그대로다
  await app.page.getByRole('alertdialog').getByRole('button', { name: '취소' }).click();
  await app.page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  expect(disk('다른 글.md')).toBe('또 고침\n');
  await compare.getByRole('button', { name: '이 파일 모두 되돌리기' }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('다른 글.md')).toBe('그대로\n'));
  await compare.waitFor({ state: 'detached' });
  await until(async () => expect(await changes().getByRole('treeitem', { name: /^다른 글/ }).count()).toBe(0));
});

it('줄 끝의 단추로 하나만 되돌린다', async () => {
  const row = changes().getByRole('treeitem', { name: /^지울 글/ });
  await row.hover();
  await row.getByRole('button', { name: /되돌리기/ }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('지울 글.md')).toBe('지울 것\n'));
  expect(existsSync(join(app.vault, '자료/조사/새 글.md'))).toBe(true);
});

it('커밋을 펴면 그 커밋이 바꾼 파일이 나오고, 바로 앞 커밋과 견준다', async () => {
  await commit('조사 자료를 더함');
  await until(async () => expect(await commits().count()).toBe(2));
  await commits().first().getByRole('button', { name: /조사 자료를 더함/ }).click();
  const files = commits().first().locator('ul');
  await until(async () => expect(await files.locator('li').count()).toBe(3));
  write('글.md', disk('글.md').replace('둘째 글', '셋째 글'));
  await files.getByRole('button', { name: /^글\.md/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  await compare.getByText('둘째 글').first().waitFor();
  // 그 뒤에 고친 것은 섞이지 않고, 지난 일이라 되돌리는 단추도 없다
  expect(await compare.getByText('셋째 글').count()).toBe(0);
  expect(await compare.getByRole('button', { name: /되돌리기/ }).count()).toBe(0);
  await app.page.screenshot({ path: 'out/e2e/versions-commit.png' });
});

it('첫 버전으로 되돌리고, 다시 돌아온다', async () => {
  await commits().last().hover();
  await commits().last().getByRole('button', { name: '이 커밋으로 되돌리기' }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('글.md')).toBe('# 제목\n\n처음 글\n'));
  await until(() => expect(existsSync(join(app.vault, '자료/조사/새 글.md'))).toBe(false));
  // 되돌린 것도 마지막 커밋에서 바뀐 것이다. 커밋이 늘지는 않는다
  await changes().getByRole('treeitem', { name: /^글\.md/ }).waitFor();
  expect(await commits().count()).toBe(2);
  await commits().first().locator('.app-commit').hover();
  await commits().first().getByRole('button', { name: '이 커밋으로 되돌리기' }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('글.md')).toContain('둘째 글'));
});

it('같은 곳을 바깥에서도 고치면 고르게 한다', async () => {
  await app.page.locator('.dv-tab', { hasText: '글.md' }).first().click();
  await editor().getByText('처음 글').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type('!내가');
  write('글.md', '# 제목\n\n바깥에서 고친 글\n');
  const conflict = app.page.getByRole('region', { name: '겹친 곳 고르기' });
  await conflict.waitFor();
  await app.page.screenshot({ path: 'out/e2e/conflict.png' });
  await conflict.getByRole('button', { name: /이 창에서 쓴 글/ }).first().click();
  await conflict.getByRole('button', { name: '이대로 저장' }).click();
  await until(() => expect(disk('글.md')).toContain('!내가'));
  await conflict.waitFor({ state: 'detached' });
});

it('속성도 원래 칸 그대로 나란히·통합으로 견준다', async () => {
  write('속성문서.md', '---\ntitle: 초안\ndone: false\n---\n\n원래 문단\n');
  await changes().getByRole('treeitem', { name: /^속성문서/ }).waitFor();
  await commit('속성 문서 기준');
  write('속성문서.md', '---\ntitle: 초안\ndone: true\nauthor: 지니\n---\n\n고친 문단\n');
  await changes().getByRole('treeitem', { name: /^속성문서/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  const done = (tone: string) => compare.locator(`.dd-property[data-diff="${tone}"][data-change="property:done"] input[type="checkbox"]`);
  await compare.locator('.dd-property[data-diff="added"]', { hasText: 'author' }).waitFor();
  expect([await done('removed').isChecked(), await done('added').isChecked()]).toEqual([false, true]);
  expect(await compare.locator('.dd-property-empty').count()).toBe(1);
  await app.page.screenshot({ path: 'out/e2e/versions-split-props.png' });
  await compare.getByRole('button', { name: '통합' }).click();
  await until(async () => expect(await compare.locator('.dd-diff-pane').count()).toBe(1));
  expect([await done('removed').isChecked(), await done('added').isChecked()]).toEqual([false, true]);
  await app.page.screenshot({ path: 'out/e2e/versions-inline-props.png' });
  await compare.getByRole('button', { name: '원문' }).click();
  await compare.locator('.dd-vc-source').waitFor();
  await compare.getByRole('button', { name: '문서' }).click();
  await compare.getByRole('button', { name: '나란히' }).click();
});

it('표는 바뀐 칸만 칠하고, 변경 하나만 되돌린다. 견주는 화면은 그대로 남는다', async () => {
  const table = (value: string) => `| 이름 | 값 |\n| --- | --- |\n| 가 | ${value} |\n| 나 | 9 |\n`;
  write('표문서.md', `첫 글\n\n${table('1')}\n끝 글\n`);
  await changes().getByRole('treeitem', { name: /^표문서/ }).waitFor();
  await commit('표 기준');
  write('표문서.md', `고친 첫 글\n\n${table('2')}\n끝 글\n`);
  await changes().getByRole('treeitem', { name: /^표문서/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  await compare.locator('[data-diff-cell]').first().waitFor();
  expect(await compare.locator('[data-diff-cell]').allInnerTexts()).toEqual(['1', '2']);
  await app.page.screenshot({ path: 'out/e2e/versions-table.png' });
  await compare.getByRole('group', { name: /^수정: \| 이름/ }).getByRole('button', { name: '되돌리기' }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('표문서.md')).toBe(`고친 첫 글\n\n${table('1')}\n끝 글\n`));
  await until(async () => expect(await compare.locator('[data-diff-cell]').count()).toBe(0));
  await compare.locator('[data-change]').first().waitFor();
});

it('아웃라인은 아웃라인 줄로 견주고, 하나만 되돌린다', async () => {
  const outline = (title: string, text: string, isCompleted: boolean) => JSON.stringify({ version: '1.0.0', id: 'o', title: '계획', rootNodes: [{ id: 'a', text: title, children: [{ id: 'b', text, children: [] }, { id: 'c', text: '점검', nodeType: 'todo', isCompleted, children: [] }] }], createdAt: 1, updatedAt: 1 }, null, 2);
  write('계획.outline', outline('**굵은** 묶음', '옛 항목', false));
  await changes().getByRole('treeitem', { name: /^계획/ }).waitFor();
  await commit('아웃라인 기준');
  write('계획.outline', outline('**굵은** 묶음', '새 항목', true));
  await changes().getByRole('treeitem', { name: /^계획/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  await compare.locator('.dd-outline-row strong', { hasText: '굵은' }).first().waitFor();
  expect(await compare.locator('.dd-outline-diff-cell[data-change="node:b"]').allInnerTexts()).toEqual(['옛 항목', '새 항목']);
  await app.page.screenshot({ path: 'out/e2e/versions-outline.png' });
  await compare.getByRole('button', { name: '통합' }).click();
  await until(async () => expect(await compare.locator('.dd-outline-diff-cell[data-change="node:b"]').count()).toBe(1));
  await app.page.screenshot({ path: 'out/e2e/versions-outline-unified.png' });
  await compare.getByRole('group', { name: '수정: 새 항목' }).getByRole('button', { name: '되돌리기' }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect([disk('계획.outline').includes('옛 항목'), disk('계획.outline').includes('"isCompleted": true')]).toEqual([true, true]));
});

it('글자로 여는 파일은 원문으로 견주고, 이전·다음과 변경마다 되돌리기가 있다', async () => {
  const csv = (first: string, last: string) => ['이름,시간', `하늘,${first}`, ...Array.from({ length: 80 }, (_, index) => `사람${index},1`), `바다,${last}`, ''].join('\n');
  write('표.csv', csv('8', '8'));
  await changes().getByRole('treeitem', { name: /^표\.csv/ }).waitFor();
  await commit('CSV 기준');
  write('표.csv', csv('6', '7'));
  await changes().getByRole('treeitem', { name: /^표\.csv/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  const cards = compare.locator('.dd-vc-source .dd-vc-change');
  await until(async () => expect(await cards.count()).toBe(2));
  await compare.getByRole('button', { name: '다음 변경' }).click();
  await until(async () => expect(await cards.first().getAttribute('data-current')).toBe('true'));
  await compare.getByRole('button', { name: '다음 변경' }).click();
  await until(async () => expect(await cards.last().getAttribute('data-current')).toBe('true'));
  await app.page.screenshot({ path: 'out/e2e/versions-csv.png' });
  await cards.last().getByRole('button', { name: '되돌리기' }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('표.csv')).toBe(csv('6', '8')));
});

it('SVG 파일은 기본으로 이미지로 비교하고 원문 보기로도 전환한다', async () => {
  write('그림.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#eee"/></svg>\n');
  await changes().getByRole('treeitem', { name: /^그림\.svg/ }).waitFor();
  await commit('그림 기준');
  write('그림.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3a86ff"/></svg>\n');
  await changes().getByRole('treeitem', { name: /^그림\.svg/ }).click();
  const compare = app.page.locator('.app-compare:visible');
  await compare.locator('.dd-vc-pictures img').first().waitFor();
  expect(await compare.locator('.dd-vc-pictures img').count()).toBe(2);
  await app.page.screenshot({ path: 'out/e2e/versions-svg-image.png' });
  await compare.getByRole('button', { name: '원문' }).click();
  await compare.locator('.dd-vc-source').waitFor();
  await compare.getByRole('button', { name: '이미지' }).click();
  await compare.locator('.dd-vc-pictures img').first().waitFor();
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
