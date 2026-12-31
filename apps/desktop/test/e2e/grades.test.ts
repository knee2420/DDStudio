import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { FEATURES, type Feature } from '../../src/platform/entitlement/common/features';
import { callHost, launchApp, until, type RunningApp } from './app';

// 기능 이름표 모두를 등급마다 화면에서 부른다. 새 이름표를 더하면 여기에도 적어야 통과한다
/** 명령 찾기에서 부르는 이름. null은 명령이 아니라 다른 자리에 있는 것이고, 까닭을 적는다 */
const ENTRY: Record<Feature, string | null> = {
  'ai.composer': '새 대화',
  'ai.inline': '이어 쓰기 제안',
  'ai.review': '문서 검토',
  'ai.parallel': null, // 에이전트의 도구. agentTools가 본다
  'ai.files': null, // 에이전트의 도구. workspaceFiles가 본다
  'backend.acp': null, // 설정의 단추. agentBackends가 본다
  'backend.api': null, // 설정의 단추. plans가 본다
  comments: '댓글',
  notes: '빈칸 채우기',
  marks: '고른 글에 마킹',
  library: '서재에 따 두기',
  citations: '인용 찾기',
  reader: '자료 요약',
  webViewer: '웹 보기',
  webCrawl: null, // 에이전트의 도구. webCrawl이 본다
  webAnalysis: null, // 에이전트의 도구. webPages가 본다
  office: null, // 파일을 열 때. formats가 본다
  convert: null, // 파일 목록의 메뉴. fileConversion이 본다
  scaffold: '목차를 아웃라인으로 보내기',
  noteGraph: '그래프 보기',
  export: '내보내기…',
  templates: null, // 새 파일 창의 탭. formats가 본다
};
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 글\n\n고객은 늘었다.\n\n## 시장\n\n넓다.\n' }, { plan: null, args: ['--agent-provider=scripted'] });
  await openText();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-grades.png' }))));

const upgrade = () => app.page.locator('.app-upgrade');
const openText = async () => {
  await app.page.getByRole('treeitem', { name: /^글\.md/ }).click();
  await app.page.locator('.app-block-editor [contenteditable="true"]:visible').first().waitFor();
};
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const run = async (title: string, isLocked: boolean) => {
  await openText();
  await app.page.keyboard.press('Control+Shift+P');
  await app.page.getByRole('combobox').last().fill(`>${title}`);
  const option = app.page.getByRole('option', { name: title }).first();
  await option.waitFor();
  expect((await option.innerText()).includes('요금제에 없음'), title).toBe(isLocked);
  await option.click();
};
const names = Object.keys(FEATURES) as Feature[];
const entries = names.flatMap((name) => (ENTRY[name] ? [[name, ENTRY[name]] as const] : []));
const features = async () => ((await callHost(app.page, 'workbench.entitlement.get', {})) as { state: { features: string[] } }).state.features.toSorted();

const allLocked = async (needsSignIn: boolean) => {
  expect(await features()).toEqual([]);
  for (const [name, title] of entries) {
    await run(title, true);
    await upgrade().getByRole('heading', { name: FEATURES[name] }).first().waitFor();
    if (needsSignIn) await upgrade().getByRole('button', { name: '로그인하기' }).waitFor();
    else await upgrade().getByText('「베이직」부터').waitFor();
    await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
    await upgrade().waitFor({ state: 'detached' });
  }
};
it('로그인 전: 모든 기능이 막히고, 로그인하라고 한다', () => allLocked(true));
it('무료: 모든 기능이 막히고, 베이직부터라고 한다', async () => {
  await signIn('무료');
  await allLocked(false);
});

const allOpen = async (without: Feature[]) => {
  expect(await features()).toEqual(names.filter((name) => !without.includes(name)).toSorted());
  for (const [name, title] of entries) {
    await run(title, false);
    // 막혔다면 창은 바로 뜬다
    await app.page.waitForTimeout(250);
    expect(await upgrade().count(), name).toBe(0);
    await app.page.keyboard.press('Escape');
    await app.page.keyboard.press('Escape');
  }
};
for (const [title, without] of [['베이직', ['backend.api']], ['프로', ['backend.api']], ['프리미엄', []]] as [string, Feature[]][]) {
  it(`${title}: ${without.length > 0 ? 'API 연결만 빼고 모두' : '모두'} 열린다`, async () => {
    await signIn(title);
    await allOpen(without);
  });
}

it('화면을 거치지 않고 본체에 바로 적어도 등급을 따른다', async () => {
  const now = Date.now();
  const calls: [Feature, string, unknown][] = [
    ['library', 'workbench.library.save', { records: [{ documentSourceId: 'src_1', uri: '글.md', kind: 'web', title: '자료', url: 'https://example.org/', createdAt: now, updatedAt: now }] }],
    ['export', 'workbench.export.preview', { document: { title: '글', chapters: [{ uri: '글.md', title: '글', markdown: '# 글' }], paper: 'A4', contents: false } }],
    ['templates', 'workbench.templates.create', { templateId: 'x', values: {}, folder: '', today: '2026-12-29' }],
    ['convert', 'workbench.files.convert', { uri: '글.csv' }],
    ['citations', 'workbench.citations.search', { query: 'x', openAccessOnly: false }],
  ];
  await signIn('무료');
  for (const [name, contract, input] of calls) await expect(callHost(app.page, contract, input), name).rejects.toThrow(/베이직부터/);
  await signIn('베이직');
  for (const [name, contract, input] of calls.slice(0, 2)) {
    const why = await callHost(app.page, contract, input).then(() => '', (error: Error) => error.message);
    expect(why, name).not.toMatch(/베이직부터/);
  }
  expect(app.errors).toEqual([]);
});
